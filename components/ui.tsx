"use client";
import { Bookmark, Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, LoaderCircle, Minus, Plus, Sun, X } from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { sky, useApi, useDebounced } from "@/lib/client";
import { toggleSaved, useStore, type Saved } from "@/lib/store";
import type { City, ClimateMonth, LatLon, Photo as PhotoT, Place, Provenance } from "@/lib/types";

/** Símbolo: una esfera satinada y la loxodrómica que la recorre. */
export function Mark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="currentColor" />
      <path d="M5.500 21.500C11 26 23 24.600 25 17.200c1.500-5.600-4.300-9-8.500-6.900-3.600 1.900-3.300 6.600-.2 7.400" stroke="var(--bg)" strokeWidth="2.300" strokeLinecap="round" />
    </svg>
  );
}

export function Photo({ photo, alt, children, sizes, className = "", eager }: { photo?: PhotoT; alt: string; children?: ReactNode; sizes?: 250 | 500 | 960 | 1280; className?: string; eager?: boolean }) {
  const [broken, setBroken] = useState(false);
  // Commons sirve anchos fijos: se pide el adecuado al hueco.
  const src = photo && sizes ? photo.url.replace(/\/\d+px-/, `/${sizes}px-`) : photo?.url;
  return (
    <div className={`photo ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && !broken ? <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" onError={() => setBroken(true)} /> : null}
      {children}
    </div>
  );
}
export const Credit = ({ photo, prefix = "Foto" }: { photo?: PhotoT; prefix?: string }) =>
  photo ? <span className="credit">{prefix}: <a href={photo.page} target="_blank" rel="noreferrer">{photo.author ?? "autor en Wikimedia Commons"}{photo.license ? `, ${photo.license}` : ""}</a></span> : null;

export function Source({ source }: { source: Provenance }) {
  const when = source.fetchedAt && new Date(source.fetchedAt).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" });
  const t = <>{source.provider}{when ? `, consultado el ${when}` : ""}</>;
  return <span className="tiny muted">Fuente: {source.ref ? <a className="link" href={source.ref} target="_blank" rel="noreferrer">{t}</a> : t}</span>;
}

export const Spinner = ({ size = 18 }: { size?: number }) => <LoaderCircle size={size} className="spin" aria-hidden="true" />;
export const Loading = ({ text, rows = 3 }: { text: string; rows?: number }) => (
  <div className="stack" role="status"><span className="muted small row"><Spinner /> {text}</span>{Array.from({ length: rows }, (_, i) => <div key={i} className="skel" style={{ height: 60 }} />)}</div>
);
export const Failed = ({ error, retry }: { error: string; retry?: () => void }) => (
  <div className="note warn row between wrap-x" role="alert"><span>{error}</span>{retry && <button className="btn sm" onClick={retry}>Reintentar</button>}</div>
);
export const Empty = ({ title, text, children }: { title: string; text?: string; children?: ReactNode }) => (
  <div className="empty"><h2>{title}</h2>{text && <p className="muted">{text}</p>}{children}</div>
);
/** Créditos de las fotos de una pantalla, en un solo sitio y siempre accesibles. */
export const Credits = ({ list, children }: { list: { photo?: PhotoT; name: string }[]; children?: ReactNode }) => (
  <details className="credits"><summary>Fuentes y créditos de las fotos</summary><div>{children}{[...new Map(list.filter((x) => x.photo).map((x) => [x.name + x.photo!.url, x])).values()].map((x) => <span key={x.name + x.photo!.url}><Credit photo={x.photo} prefix={x.name} /> · </span>)}</div></details>
);

export function SkyIcon({ code, size = 20 }: { code: number; size?: number }) {
  const s = sky(code), I = { sun: Sun, "cloud-sun": CloudSun, cloud: Cloud, fog: CloudFog, rain: CloudRain, snow: CloudSnow, storm: CloudLightning }[s.icon];
  return <I size={size} aria-label={s.text} />;
}

export function Stepper({ label, value, min = 0, max = 30, onChange }: { label: string; value: number; min?: number; max?: number; onChange: (n: number) => void }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="icon-btn" aria-label={`Quitar: ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus size={17} /></button>
      <output className="num">{value}</output>
      <button type="button" className="icon-btn" aria-label={`Añadir: ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus size={17} /></button>
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className={`modal ${wide ? "wide" : ""}`} aria-label={title} onCancel={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="modal-head"><h2 style={{ fontSize: "1.3rem" }}>{title}</h2><button className="icon-btn" aria-label="Cerrar" onClick={onClose}><X size={20} /></button></div>
      {children}
    </dialog>
  );
}

/* Avisos */
type Toast = { id: number; text: string; action?: { label: string; run: () => void } } | null;
let current: Toast = null;
const listeners = new Set<() => void>();
export function toast(text: string, action?: { label: string; run: () => void }) {
  const t = { id: Date.now() + Math.random(), text, action };
  current = t;
  listeners.forEach((f) => f());
  setTimeout(() => { if (current === t) { current = null; listeners.forEach((f) => f()); } }, action ? 6500 : 3500);
}
export function Toaster() {
  const t = useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => current, () => null);
  return <div aria-live="polite">{t && <div key={t.id} className="toast"><span>{t.text}</span>{t.action && <button onClick={() => { t.action!.run(); current = null; listeners.forEach((f) => f()); }}>{t.action.label}</button>}</div>}</div>;
}

export function SaveButton({ item, label, className = "" }: { item: Saved; label?: boolean; className?: string }) {
  const on = useStore().saved.some((s) => s.id === item.id);
  const click = () => { toggleSaved(item); toast(on ? "Quitado de guardados" : "Guardado", { label: "Deshacer", run: () => toggleSaved(item) }); };
  return <button type="button" className={`${label ? "btn" : "icon-btn"} ${className}`} aria-pressed={on} aria-label={label ? undefined : `${on ? "Quitar de" : "Añadir a"} guardados: ${item.name}`} onClick={click}><Bookmark size={19} strokeWidth={1.8} fill={on ? "currentColor" : "none"} />{label && (on ? "Guardado" : "Guardar")}</button>;
}

/** Autocompletado accesible para ciudades y lugares. */
export function Finder({ kind, near, placeholder, onPick, label, autoFocus, bare, initial = "" }: {
  kind: "city" | "place" | "both"; near?: LatLon; placeholder: string; label: string; autoFocus?: boolean; bare?: boolean; initial?: string;
  onPick: (r: { city?: City; place?: Place }) => void;
}) {
  const [q, setQ] = useState(initial), [open, setOpen] = useState(false), [hi, setHi] = useState(0);
  const id = useId(), d = useDebounced(q.trim());
  const on = open && d.length >= 2;
  const cities = useApi<City[]>("cities", on && kind !== "place" ? { q: d } : null);
  const places = useApi<Place[]>("places", on && kind !== "city" && d.length >= 3 ? { q: d, lat: near?.lat, lon: near?.lon } : null);
  const list = [
    ...(cities.data ?? []).slice(0, kind === "both" ? 4 : 8).map((city) => ({ city, place: undefined, t: city.name, s: [city.admin, city.country].filter(Boolean).join(", ") })),
    ...(places.data ?? []).map((place) => ({ place, city: undefined, t: place.name, s: place.address ?? "" })),
  ];
  const pick = (i: number) => { const r = list[i]; if (!r) return; onPick(r); setQ(bare ? r.t : ""); setOpen(false); };
  const loading = cities.loading || places.loading || q.trim() !== d, eager = useRef(false);
  // Intro antes de que lleguen los resultados: se elige el primero en cuanto aparece.
  useEffect(() => { if (eager.current && !loading) { eager.current = false; if (on) pick(0); } });
  const error = cities.error && places.error ? cities.error : kind === "city" ? cities.error : kind === "place" ? places.error : undefined;
  return (
    <div className="search" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <input className={bare ? "bare" : "input"} role="combobox" aria-label={label} aria-expanded={on} aria-controls={id} aria-autocomplete="list" aria-activedescendant={on && list[hi] ? `${id}-${hi}` : undefined}
        placeholder={placeholder} value={q} autoFocus={autoFocus} autoComplete="off" onFocus={() => setOpen(true)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); eager.current = false; }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setHi(Math.min(hi + 1, list.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi(Math.max(hi - 1, 0)); }
          else if (e.key === "Enter" && open && q.trim().length > 1) { e.preventDefault(); if (loading) eager.current = true; else pick(hi); }
          else if (e.key === "Escape") setOpen(false);
        }} />
      {on && <div className="results" id={id} role="listbox">
        {list.map((r, i) => (
          <div key={i} role="presentation">
            {kind === "both" && (i === 0 || !!list[i - 1].city !== !!r.city) && <div className="lbl">{r.city ? "Ciudades" : "Lugares y direcciones"}</div>}
            <button type="button" role="option" id={`${id}-${i}`} aria-selected={i === hi} tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(i)}><b>{r.t}</b><span className="tiny muted">{r.s}</span></button>
          </div>
        ))}
        {loading ? <div className="lbl row"><Spinner size={15} /> Buscando</div> : error ? <div className="lbl">{error}</div> : !list.length ? <div className="lbl">Nada para «{d}».</div> : null}
      </div>}
    </div>
  );
}

const MONTHS = ["E", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
export function Climate({ months, active, source }: { months: ClimateMonth[]; active?: number; source: string }) {
  const max = Math.max(...months.map((m) => m.hi)), min = Math.min(...months.map((m) => m.lo)), k = 100 / Math.max(1, max - min);
  return (
    <figure>
      <div className="clima num">
        {months.map((m, i) => (
          <div key={i} className={i === active ? "on" : ""} title={`${m.lo}–${m.hi} °C, ${m.wet} ${m.wet === 1 ? "día" : "días"} con lluvia`}>
            {MONTHS[i]}<div className="bar-t"><i style={{ top: `${(max - m.hi) * k}%`, bottom: `${(m.lo - min) * k}%` }} /></div>{m.hi}°<br /><span className="muted">{m.lo}°</span><br /><span className="muted">{m.wet} d</span>
          </div>
        ))}
      </div>
      <figcaption className="tiny muted" style={{ marginTop: 8 }}>Máxima, mínima y días con lluvia. {source}.</figcaption>
    </figure>
  );
}
