"use client";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { useApi } from "@/lib/client";
import { fmtDate } from "@/lib/geo";
import { MONTH } from "@/lib/catalog";
import { climateItems } from "@/lib/packing";
import type { CountryInfo } from "@/lib/server/providers";
import { updateTrip } from "@/lib/store";
import type { CheckItem, ClimateMonth, Trip } from "@/lib/types";

export function Prep({ trip }: { trip: Trip }) {
  const [text, setText] = useState(""), [group, setGroup] = useState("Documentos"), city = trip.brief.stops[0].city, m = +trip.brief.start.slice(5, 7) - 1;
  const clim = useApi<{ months: ClimateMonth[]; source: string }>("climate", { lat: city.lat, lon: city.lon }), country = useApi<CountryInfo>("country", city.cc ? { cc: city.cc } : null);
  const c = clim.data?.months[m], ideas = (c ? climateItems(c) : []).filter((t) => !trip.checklist.some((i) => i.text === t));
  const set = (fn: (l: CheckItem[]) => CheckItem[]) => updateTrip(trip.id, (t) => ({ ...t, checklist: fn(t.checklist) }));
  const add = (g: string, t: string) => set((l) => [...l, { id: crypto.randomUUID(), group: g, text: t, done: false }]);
  const groups = [...new Set([...trip.checklist.map((i) => i.group), "Documentos"])], done = trip.checklist.filter((i) => i.done).length;
  const holidays = country.data?.holidays.filter((h) => trip.days.some((d) => d.date === h.date)) ?? [];
  return (
    <div className="stack" style={{ gap: 28 }}>
      <div className="stack"><p className="num"><b className="big">{done}</b> <span className="muted">de {trip.checklist.length}</span></p><div className="meter"><i className="plan" style={{ opacity: 1, width: `${(done / Math.max(1, trip.checklist.length)) * 100}%` }} /></div></div>
      {ideas.length > 0 && c && <section className="stack"><p className="muted" title={clim.data!.source}>En {MONTH[m]} suele hacer {c.lo}–{c.hi} °C en {city.name}.</p><div className="chips">{ideas.map((t) => <button key={t} className="chip" onClick={() => add("Ropa", t)}><Plus size={15} /> {t}</button>)}</div></section>}
      {holidays.length > 0 && <p className="note">Festivo: {holidays.map((h) => `${h.name}, ${fmtDate(h.date)}`).join("; ")}. Comprueba horarios.</p>}
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { add(group, text.trim()); setText(""); } }}><input className="input grow" style={{ background: "var(--surface)" }} aria-label="Nuevo elemento" placeholder="Añadir" value={text} onChange={(e) => setText(e.target.value)} /><select className="input" style={{ width: 150, backgroundColor: "var(--surface)" }} aria-label="Grupo" value={group} onChange={(e) => setGroup(e.target.value)}>{[...new Set([...groups, "Ropa", "Otros"])].map((g) => <option key={g}>{g}</option>)}</select></form>
      <div className="list2" style={{ rowGap: 26 }}>{groups.map((g) => <section key={g}><h2 style={{ fontSize: "1.1rem", marginBottom: 4 }}>{g}</h2>{trip.checklist.filter((i) => i.group === g).map((i) => <div key={i.id} className="row between"><label className="check grow"><input type="checkbox" checked={i.done} onChange={() => set((l) => l.map((x) => (x.id === i.id ? { ...x, done: !x.done } : x)))} /><span>{i.text}</span></label><button className="icon-btn" aria-label={`Quitar ${i.text}`} onClick={() => set((l) => l.filter((x) => x.id !== i.id))}><X size={16} /></button></div>)}</section>)}</div>
      <p className="small muted">Requisitos de entrada: <a className="link" target="_blank" rel="noreferrer" href="https://www.exteriores.gob.es/es/ServiciosAlCiudadano/Paginas/Recomendaciones-de-viaje.aspx">web oficial de Exteriores</a>. No anotes aquí números de documento.</p>
    </div>
  );
}
