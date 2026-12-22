"use client";
import { FolderInput, Map as MapIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { openPlace } from "@/components/PlaceCard";
import { Credits, Empty, Loading, Modal, Photo, SaveButton } from "@/components/ui";
import { moveSaved, useStore, type Saved } from "@/lib/store";

const BASE = ["Quiero visitar", "Para comer", "Miradores", "Próximos viajes", "Ideas"];

export default function SavedPage() {
  const { saved, ready } = useStore(), router = useRouter(), [col, setCol] = useState(""), [move, setMove] = useState<Saved>(), [name, setName] = useState("");
  const cols = [...new Set(saved.map((s) => s.collection))], list = saved.filter((s) => !col || s.collection === col);
  const to = (c: string) => { if (move && c.trim()) moveSaved(move.id, c.trim().slice(0, 40)); setMove(undefined); setName(""); };
  const open = (s: Saved) => (s.cityId ? router.push(`/destino/${s.cityId}`) : s.place ? openPlace(s.place) : router.push(`/mapa?lat=${s.lat}&lon=${s.lon}`));
  return (
    <div className="wrap page">
      <div className="head"><h1>Guardados</h1>{saved.some((s) => s.place) && <Link className="btn" href="/mapa"><MapIcon size={18} strokeWidth={1.8} /> Mapa</Link>}</div>
      {!ready ? <Loading text="Cargando" /> : !saved.length ? <Empty title="Nada guardado todavía"><Link className="btn primary" href="/explorar">Explorar</Link></Empty> : <>
        {cols.length > 1 && <div className="segs" role="tablist" aria-label="Colecciones" style={{ marginBottom: 22 }}><button role="tab" aria-selected={!col} onClick={() => setCol("")}>Todo</button>{cols.map((c) => <button key={c} role="tab" aria-selected={c === col} onClick={() => setCol(c)}>{c}</button>)}</div>}
        <div className="gallery">{list.map((s) => <div key={s.id} className="tile"><button style={{ position: "absolute", inset: 0 }} onClick={() => open(s)}><Photo photo={s.photo} sizes={960} alt=""><div className="over"><h3>{s.name}</h3><span className="small">{s.subtitle}</span></div></Photo></button><SaveButton className="corner" item={s} /><button className="icon-btn corner" style={{ right: 58 }} aria-label={`Mover ${s.name} a otra colección`} onClick={() => setMove(s)}><FolderInput size={18} strokeWidth={1.8} /></button></div>)}</div>
        <Credits list={list.map((s) => ({ photo: s.photo, name: s.name }))} /></>}
      {move && <Modal title="Colección" onClose={() => setMove(undefined)}><div className="stack"><div className="group" style={{ background: "var(--fill)" }}>{[...new Set([...BASE, ...cols])].map((c) => <button key={c} onClick={() => to(c)}>{c}{move.collection === c && <span className="v small">Actual</span>}</button>)}</div>
        <form className="row" onSubmit={(e) => { e.preventDefault(); to(name); }}><input className="input" aria-label="Nueva colección" placeholder="Nueva colección" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn" disabled={!name.trim()}>Crear</button></form></div></Modal>}
    </div>
  );
}
