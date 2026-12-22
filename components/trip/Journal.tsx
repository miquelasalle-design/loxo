"use client";
import { ImagePlus, Plus, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Empty, Modal, Spinner, toast } from "@/components/ui";
import { fmtDate, fmtDistance, haversine, nowIn } from "@/lib/geo";
import { getPhoto, putPhoto, undoTrip, updateTrip } from "@/lib/store";
import type { Trip } from "@/lib/types";

const MapView = dynamic(() => import("@/components/Map"), { ssr: false });

export function Journal({ trip }: { trip: Trip }) {
  const [adding, setAdding] = useState(false);
  const seen = trip.days.flatMap((d) => d.items.filter((i) => i.done && i.place).map((i) => i.place!));
  const marks = [...new Map([...seen, ...trip.journal.flatMap((j) => (j.place ? [j.place] : []))].map((p) => [p.id, p])).values()];
  const km = seen.reduce((s, p, i) => s + (i ? haversine(seen[i - 1], p) : 0), 0), days = [...new Set(trip.journal.map((j) => j.date))].sort(), photos = trip.journal.reduce((n, j) => n + j.photos.length, 0);
  return (
    <div className="stack" style={{ gap: 30 }}>
      {marks.length > 0 && <section><div style={{ height: 300, borderRadius: "var(--r-4)", overflow: "hidden" }}><MapView center={marks[0]} fitKey={marks.map((m) => m.id).join()} stops={marks.map((p, i) => ({ id: p.id, label: String(i + 1), title: p.name, lat: p.lat, lon: p.lon }))} /></div>
        <p className="muted num" style={{ marginTop: 10 }}>{seen.length} {seen.length === 1 ? "lugar" : "lugares"}{km > 0 && `, ${fmtDistance(km)} en línea recta`}, {photos} {photos === 1 ? "foto" : "fotos"}</p></section>}
      {trip.journal.length > 0 && <button className="btn primary" style={{ justifySelf: "start" }} onClick={() => setAdding(true)}><Plus size={18} /> Recuerdo</button>}
      {days.length ? days.map((d) => <section key={d}><h2 style={{ fontSize: "1.2rem", marginBottom: 12 }}>{fmtDate(d, { weekday: "long", day: "numeric", month: "long" })}</h2>{trip.journal.filter((j) => j.date === d).map((j) => <article key={j.id} className="stack" style={{ marginBottom: 34 }}>
        {j.photos.length > 0 && <div style={{ display: "grid", gap: 6, gridTemplateColumns: j.photos.length === 1 ? "1fr" : "2fr 1fr", gridAutoRows: j.photos.length === 1 ? "min(460px,60vw)" : "min(225px,32vw)" }}>{j.photos.map((p, i) => <div key={p} style={i === 0 && j.photos.length > 2 ? { gridRow: "span 2" } : undefined}><Local id={p} alt={j.title || `Foto del ${fmtDate(d)}`} /></div>)}</div>}
        <div className="row between" style={{ alignItems: "start" }}><div>{j.title && <h3 style={{ fontSize: "1.25rem" }}>{j.title}</h3>}{j.place && <p className="small muted">{j.place.name}</p>}{j.text && <p style={{ whiteSpace: "pre-wrap", marginTop: 6 }}>{j.text}</p>}</div><button className="icon-btn" aria-label={`Eliminar ${j.title || "recuerdo"}`} onClick={() => { updateTrip(trip.id, (t) => ({ ...t, journal: t.journal.filter((x) => x.id !== j.id) })); toast("Recuerdo eliminado", { label: "Deshacer", run: () => undoTrip(trip.id) }); }}><Trash2 size={18} strokeWidth={1.8} /></button></div></article>)}</section>)
        : <Empty title="Guarda lo que quieras recordar"><button className="btn primary" onClick={() => setAdding(true)}><Plus size={18} /> Recuerdo</button></Empty>}
      {adding && <Memory trip={trip} onClose={() => setAdding(false)} />}
    </div>
  );
}

function Memory({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const today = nowIn(trip.brief.stops[0].city.tz).date;
  const [title, setTitle] = useState(""), [text, setText] = useState(""), [date, setDate] = useState(trip.days.some((d) => d.date === today) ? today : trip.brief.start), [photos, setPhotos] = useState<string[]>([]), [placeId, setPlaceId] = useState(""), [busy, setBusy] = useState(false);
  const places = trip.days.find((d) => d.date === date)?.items.flatMap((i) => (i.place ? [i.place] : [])) ?? [];
  const attach = async (files: FileList | null) => {
    if (!files?.length) return;
    // La lista se copia antes de vaciar el campo.
    const list = [...files];
    setBusy(true);
    try { const ids: string[] = []; for (const f of list) ids.push(await putPhoto(f)); setPhotos((p) => [...p, ...ids]); } catch { toast("No se ha podido leer alguna foto. Prueba con JPG o PNG."); }
    setBusy(false);
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !text.trim() && !photos.length) return toast("Escribe algo o añade una foto");
    updateTrip(trip.id, (t) => ({ ...t, journal: [...t.journal, { id: crypto.randomUUID(), date, title: title.trim(), text: text.trim(), photos, place: places.find((p) => p.id === placeId) }] }));
    toast("Guardado en tu diario"); onClose();
  };
  return (
    <Modal title="Nuevo recuerdo" onClose={onClose}><form className="stack" onSubmit={save}>
      {photos.length > 0 && <div className="row wrap-x">{photos.map((p) => <div key={p} style={{ width: 96, height: 72 }}><Local id={p} alt="Foto añadida" /></div>)}</div>}
      <label className="btn" style={{ minHeight: 64 }}>{busy ? <Spinner /> : <ImagePlus size={19} strokeWidth={1.8} />} Fotos<input type="file" accept="image/*" multiple className="sr" onChange={(e) => { void attach(e.target.files); e.target.value = ""; }} /></label>
      <input className="input" aria-label="Título" placeholder="Título" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className="input" aria-label="Texto" placeholder="¿Qué quieres recordar?" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="group" style={{ background: "var(--fill)" }}><label><span>Día</span><select value={date} onChange={(e) => { setDate(e.target.value); setPlaceId(""); }}>{trip.days.map((d) => <option key={d.date} value={d.date}>{fmtDate(d.date)}</option>)}</select></label><label><span>Lugar</span><select value={placeId} onChange={(e) => setPlaceId(e.target.value)}><option value="">Ninguno</option>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>
      <button className="btn primary" disabled={busy}>Guardar</button><p className="tiny muted">Se queda en este dispositivo.</p></form></Modal>
  );
}

function Local({ id, alt }: { id: string; alt: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => { let u = "", live = true; getPhoto(id).then((b) => { if (b && live) { u = URL.createObjectURL(b); setUrl(u); } }); return () => { live = false; if (u) URL.revokeObjectURL(u); }; }, [id]);
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt={alt} style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "var(--r-3)" }} /> : <div className="skel" style={{ height: "100%" }} />;
}
