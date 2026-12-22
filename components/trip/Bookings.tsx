"use client";
import { ExternalLink, Plus } from "lucide-react";
import { useState } from "react";
import { Empty, Modal, toast } from "@/components/ui";
import { fmtDate } from "@/lib/geo";
import { undoTrip, updateTrip } from "@/lib/store";
import type { Booking, BookingKind, BookingStatus, Trip } from "@/lib/types";

const KIND: Record<BookingKind, string> = { vuelo: "Vuelo", hotel: "Alojamiento", restaurante: "Restaurante", actividad: "Actividad", transporte: "Transporte", entrada: "Entrada", otro: "Otro" };
const STATUS: Record<BookingStatus, string> = { pendiente: "Pendiente", consultada: "Consultada", reservada: "Reservada", confirmada: "Confirmada", cancelada: "Cancelada", completada: "Completada" };
const TONE: Partial<Record<BookingStatus, string>> = { confirmada: "ok", completada: "ok", pendiente: "warn", cancelada: "bad" };

export function Bookings({ trip }: { trip: Trip }) {
  const [edit, setEdit] = useState<Booking>();
  const blank = (): Booking => ({ id: crypto.randomUUID(), kind: "vuelo", title: "", date: trip.brief.start, status: "pendiente" });
  const list = [...trip.bookings].sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? "")));
  return (
    <div className="stack" style={{ gap: 22 }}>
      {list.length ? <><button className="btn primary" style={{ justifySelf: "start" }} onClick={() => setEdit(blank())}><Plus size={18} /> Reserva</button><div>{list.map((b) => <div key={b.id} className="place"><button className="row grow" style={{ gap: 14 }} onClick={() => setEdit(b)}><span className="num" style={{ width: 62, textAlign: "center", flex: "none" }}><b style={{ fontSize: "1.3rem", fontWeight: 600 }}>{+b.date.slice(8)}</b><br /><span className="tiny muted">{fmtDate(b.date, { month: "short" })}</span></span><span className="grow"><h3>{b.title}</h3><span className="small muted">{[KIND[b.kind], b.time, b.reference].filter(Boolean).join(" · ")}</span><br /><span className={`tag ${TONE[b.status] ?? ""}`}>{STATUS[b.status]}</span></span></button>
        {b.url && <a className="icon-btn" href={b.url} target="_blank" rel="noreferrer" aria-label={`Gestionar ${b.title}`}><ExternalLink size={18} strokeWidth={1.8} /></a>}</div>)}</div></>
        : <Empty title="Sin reservas" text="Guarda aquí las que hagas fuera, también sin conexión."><button className="btn primary" onClick={() => setEdit(blank())}><Plus size={18} /> Reserva</button></Empty>}
      {edit && <Form b={edit} exists={trip.bookings.some((x) => x.id === edit.id)} onClose={() => setEdit(undefined)}
        onSave={(b) => { updateTrip(trip.id, (t) => ({ ...t, bookings: [...t.bookings.filter((x) => x.id !== b.id), b] })); setEdit(undefined); toast("Reserva guardada"); }}
        onDelete={() => { updateTrip(trip.id, (t) => ({ ...t, bookings: t.bookings.filter((x) => x.id !== edit.id) })); setEdit(undefined); toast("Reserva eliminada", { label: "Deshacer", run: () => undoTrip(trip.id) }); }} />}
    </div>
  );
}

function Form({ b, exists, onSave, onDelete, onClose }: { b: Booking; exists: boolean; onSave: (b: Booking) => void; onDelete: () => void; onClose: () => void }) {
  const [v, set] = useState(b), [err, setErr] = useState(""), up = (p: Partial<Booking>) => set({ ...v, ...p });
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!v.title.trim()) return setErr("Escribe un nombre.");
    if (v.url && !/^https?:\/\/\S+$/i.test(v.url)) return setErr("El enlace debe empezar por https://");
    if (v.status === "confirmada" && !v.reference?.trim()) return setErr("Para marcarla como confirmada, añade la referencia que te ha dado el proveedor.");
    onSave({ ...v, title: v.title.trim() });
  };
  return (
    <Modal title={exists ? "Editar reserva" : "Nueva reserva"} onClose={onClose}><form className="stack" onSubmit={save}>
      <div className="grid2"><label className="field"><span>Tipo</span><select className="input" value={v.kind} onChange={(e) => up({ kind: e.target.value as BookingKind })}>{Object.entries(KIND).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label><label className="field"><span>Estado</span><select className="input" value={v.status} onChange={(e) => up({ status: e.target.value as BookingStatus })}>{Object.entries(STATUS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label></div>
      <label className="field"><span>Nombre</span><input className="input" autoFocus value={v.title} placeholder={v.kind === "vuelo" ? "IB 3100 Madrid–Lisboa" : ""} onChange={(e) => up({ title: e.target.value })} /></label>
      <div className="grid2"><label className="field"><span>Fecha</span><input className="input" type="date" required value={v.date} onChange={(e) => up({ date: e.target.value })} /></label><label className="field"><span>Hora local</span><input className="input" type="time" value={v.time ?? ""} onChange={(e) => up({ time: e.target.value || undefined })} /></label><label className="field"><span>Proveedor</span><input className="input" value={v.provider ?? ""} onChange={(e) => up({ provider: e.target.value })} /></label><label className="field"><span>Referencia</span><input className="input" autoComplete="off" value={v.reference ?? ""} onChange={(e) => up({ reference: e.target.value })} /></label></div>
      <label className="field"><span>Enlace de gestión</span><input className="input" inputMode="url" value={v.url ?? ""} onChange={(e) => up({ url: e.target.value })} /></label>
      <label className="field"><span>Notas</span><textarea className="input" value={v.notes ?? ""} onChange={(e) => up({ notes: e.target.value })} /></label>
      {err && <p className="note bad" role="alert">{err}</p>}
      <div className="row between">{exists ? <button type="button" className="btn danger" onClick={onDelete}>Eliminar</button> : <span />}<button className="btn primary">Guardar</button></div>
      <p className="tiny muted">Se guarda solo en este dispositivo y no se comparte.</p>
    </form></Modal>
  );
}
