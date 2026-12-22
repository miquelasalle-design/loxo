"use client";
import { Building2, Compass, Luggage, MapPin, Search as Icon, Utensils, Bed, TrainFront, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { catalog } from "@/lib/catalog";
import { CATEGORY, useApi, useDebounced } from "@/lib/client";
import { handoff } from "@/lib/handoff";
import { addSearch, useStore } from "@/lib/store";
import type { City, Photo, Place } from "@/lib/types";
import { Spinner } from "./ui";

export const openSearch = () => dispatchEvent(new Event("loxo:buscar"));
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
interface Hit { key: string; group: string; t: string; s?: string; photo?: Photo; icon: ReactNode; go: () => void }
const icon = (c: Place["category"]) => { const I = ["restaurante", "cafe", "bar", "panaderia"].includes(c) ? Utensils : c === "hotel" ? Bed : c === "transporte" ? TrainFront : c === "otro" ? MapPin : Building2; return <I size={18} strokeWidth={1.7} />; };

/** Buscador único: viajes, guardados, destinos, ciudades, lugares y direcciones. */
export function Search() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const f = () => setOpen(true), k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen(true); } };
    addEventListener("loxo:buscar", f); addEventListener("keydown", k);
    return () => { removeEventListener("loxo:buscar", f); removeEventListener("keydown", k); };
  }, []);
  return open ? <Box onClose={() => setOpen(false)} /> : null;
}

function Box({ onClose }: { onClose: () => void }) {
  const router = useRouter(), { trips, saved, searches } = useStore(), ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState(""), [hi, setHi] = useState(0), d = useDebounced(q.trim()), on = d.length >= 2;
  useEffect(() => { const x = ref.current!; if (!x.open) x.showModal(); return () => x.close(); }, []);
  const cities = useApi<City[]>("cities", on ? { q: d } : null), places = useApi<Place[]>("places", d.length >= 3 ? { q: d } : null);
  const hits = useMemo(() => {
    const has = (s: string) => plain(s).includes(plain(q.trim())), nav = (u: string) => () => router.push(u);
    const city = (id: number) => catalog.find((c) => c.id === id)?.photo, out: Hit[] = [];
    if (q.trim()) {
      trips.filter((t) => has(t.title)).slice(0, 3).forEach((t) => out.push({ key: t.id, group: "Tus viajes", t: t.title, photo: t.cover, icon: <Luggage size={18} />, go: nav(`/viaje/${t.id}`) }));
      saved.filter((s) => has(s.name)).slice(0, 3).forEach((s) => out.push({ key: "s" + s.id, group: "Guardados", t: s.name, s: s.subtitle, photo: s.photo, icon: <MapPin size={18} />, go: s.cityId ? nav(`/destino/${s.cityId}`) : () => { if (s.place) handoff.place = s.place; router.push(`/mapa?lat=${s.lat}&lon=${s.lon}`); } }));
      catalog.filter((c) => has(c.country)).slice(0, 4).forEach((c) => out.push({ key: "p" + c.id, group: "País", t: c.name, s: c.country, photo: c.photo, icon: <Compass size={18} />, go: nav(`/destino/${c.id}`) }));
    } else catalog.filter((_, i) => i % 7 === 0).slice(0, 5).forEach((c) => out.push({ key: "d" + c.id, group: "Destinos", t: c.name, s: c.country, photo: c.photo, icon: <Compass size={18} />, go: nav(`/destino/${c.id}`) }));
    if (on) {
      (cities.data ?? []).slice(0, 4).forEach((c) => out.push({ key: "c" + c.id, group: "Ciudades", t: c.name, s: [c.admin, c.country].filter(Boolean).join(", "), photo: city(c.id), icon: <Compass size={18} />, go: nav(`/destino/${c.id}`) }));
      (places.data ?? []).slice(0, 8).forEach((p) => out.push({ key: p.id, group: "Lugares y direcciones", t: p.name, s: [p.category !== "otro" && CATEGORY[p.category], p.address].filter(Boolean).join(" · "), icon: icon(p.category), go: () => { handoff.place = p; router.push(`/mapa?lat=${p.lat.toFixed(5)}&lon=${p.lon.toFixed(5)}`); } }));
    }
    return out;
  }, [q, on, cities.data, places.data, trips, saved, router]);
  const pick = (h?: Hit) => { if (!h) return; if (q.trim()) addSearch(q.trim()); onClose(); h.go(); };
  const loading = cities.loading || places.loading;
  return (
    <dialog ref={ref} className="modal top" aria-label="Buscar" onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="modal-head" style={{ gap: 12, paddingLeft: 20 }}>{loading ? <Spinner size={20} /> : <Icon size={20} strokeWidth={1.8} style={{ flex: "none" }} />}
        <input className="bare grow" style={{ fontSize: "1.12rem" }} autoFocus role="combobox" aria-expanded aria-controls="hits" aria-activedescendant={hits[hi] ? `hit-${hi}` : undefined} aria-label="Buscar" placeholder="Ciudad, monumento, hotel, dirección" value={q} onChange={(e) => { setQ(e.target.value); setHi(0); }}
          onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setHi(Math.min(hi + 1, hits.length - 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setHi(Math.max(0, hi - 1)); } else if (e.key === "Enter") pick(hits[hi]); }} />
        <button className="icon-btn" aria-label="Cerrar" onClick={onClose}><X size={20} /></button></div>
      {!q && searches.length > 0 && <div className="chips" style={{ marginBottom: 8 }}>{searches.slice(0, 5).map((s) => <button key={s} className="chip" onClick={() => setQ(s)}>{s}</button>)}</div>}
      <div className="hits" id="hits" role="listbox" style={{ marginInline: -10 }}>{hits.map((h, i) => (
        <div key={h.key} role="presentation">{hits[i - 1]?.group !== h.group && <div className="lbl">{h.group}</div>}
          <button role="option" id={`hit-${i}`} aria-selected={i === hi} onMouseEnter={() => setHi(i)} onClick={() => pick(h)}><span className="ico" style={h.photo ? { background: `url("${h.photo.url.replace(/\/\d+px-/, "/250px-")}") center/cover` } : undefined}>{!h.photo && h.icon}</span><span style={{ minWidth: 0 }}><b style={{ fontWeight: 560 }} className="clip">{h.t}</b>{h.s && <span className="tiny muted clip" style={{ display: "block" }}>{h.s}</span>}</span></button></div>))}
        {on && !loading && !hits.length && <p className="lbl">{places.error ?? `Nada para «${d}».`}</p>}</div>
    </dialog>
  );
}
