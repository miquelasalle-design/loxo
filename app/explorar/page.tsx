"use client";
import { ArrowLeftRight, Search as SearchIcon, Shuffle, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { openPlace, savedPlace } from "@/components/PlaceCard";
import { openSearch } from "@/components/Search";
import { Credits, Failed, Finder, Loading, Modal, Photo, SaveButton, toast } from "@/components/ui";
import { catalog, climateSource, match, MONTH, savedCity, STYLES, type Warmth } from "@/lib/catalog";
import { CATEGORY, useApi } from "@/lib/client";
import { setPrefs, useStore } from "@/lib/store";
import type { CatalogDestination, Place } from "@/lib/types";

const TABS = [["destinos", "Destinos"], ["paises", "Países"], ["lugares", "Lugares"], ["barrios", "Barrios"], ["experiencias", "Experiencias"], ["comer", "Gastronomía"]] as const;
type Tab = (typeof TABS)[number][0];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const offset = (tz: string) => {
  const p = new Intl.DateTimeFormat("en", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(new Date()).find((x) => x.type === "timeZoneName")!.value;
  return p === "GMT" ? "UTC" : p.replace("GMT", "UTC");
};

export default function Explore() {
  const { prefs } = useStore(), router = useRouter(), [tab, setTab] = useState<Tab>("destinos");
  const [styles, setStyles] = useState<string[]>([]), [warmth, setWarmth] = useState<Warmth>("igual"), [month, setMonth] = useState(5), [maxKm, setMaxKm] = useState(20000);
  const [filters, setFilters] = useState(false), [cmp, setCmp] = useState<number[]>(), [table, setTable] = useState(false), [country, setCountry] = useState("");
  useEffect(() => setMonth((new Date().getMonth() + 2) % 12), []);
  const all = useMemo(() => catalog.map((d) => match(d, { styles, month, warmth, origin: prefs.origin, maxKm })).filter((m) => !m.tooFar).sort((a, b) => b.value - a.value), [styles, month, warmth, prefs.origin, maxKm]);
  const list = country ? all.filter((m) => m.d.country === country) : all, n = styles.length + (warmth !== "igual" ? 1 : 0) + (maxKm < 20000 ? 1 : 0);
  const toggle = (id: number) => setCmp((c = []) => c.includes(id) ? c.filter((x) => x !== id) : c.length >= 4 ? (toast("Hasta cuatro destinos"), c) : [...c, id]);
  const countries = useMemo(() => Object.entries(Object.groupBy(catalog, (d) => d.country)).sort((a, b) => b[1]!.length - a[1]!.length) as [string, CatalogDestination[]][], []);

  return (
    <div className="wrap page">
      <h1>Explorar</h1>
      <button className="map-search" style={{ background: "var(--surface)", margin: "20px 0 24px", maxWidth: 620 }} onClick={openSearch}><SearchIcon size={19} strokeWidth={1.8} /> Ciudad, lugar, restaurante</button>
      <div className="row between wrap-x" style={{ marginBottom: 20, rowGap: 14 }}>
        <div className="segs" role="tablist" aria-label="Qué explorar">{TABS.map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setCountry(""); setCmp(undefined); }}>{t}</button>)}</div>
        {tab === "destinos" && <div className="row" style={{ gap: 4 }}>
          <button className="chip" aria-pressed={n > 0} onClick={() => setFilters(true)}><SlidersHorizontal size={16} /> Filtros{n > 0 && ` (${n})`}</button>
          <button className="icon-btn" aria-label="Comparar destinos" title="Comparar" aria-pressed={!!cmp} onClick={() => setCmp(cmp ? undefined : [])}><ArrowLeftRight size={19} strokeWidth={1.8} /></button>
          <button className="icon-btn" aria-label="Destino al azar" title="Sorpréndeme" onClick={() => { const top = list.slice(0, 8); if (top.length) router.push(`/destino/${top[Math.floor(Math.random() * top.length)].d.id}`); }}><Shuffle size={19} strokeWidth={1.8} /></button></div>}
      </div>

      {tab === "destinos" && <>
        {country && <button className="chip" aria-pressed style={{ marginBottom: 16 }} onClick={() => setCountry("")}>{country} <X size={15} /></button>}
        {cmp && <p className="muted small" style={{ marginBottom: 14 }} role="status">Elige entre dos y cuatro destinos.</p>}
        <div className="gallery">{list.map(({ d }) => {
          const card = <Photo photo={d.photo} sizes={960} alt={`${d.photo.subject}, ${d.name}`}><div className="over"><h3>{d.name}</h3><span className="small num">{d.country} · {d.climate![month].hi}° en {MONTH[month].slice(0, 3)}</span></div></Photo>;
          return <div key={d.id} className="tile" data-on={cmp?.includes(d.id)}>{cmp ? <button aria-pressed={cmp.includes(d.id)} aria-label={`Comparar ${d.name}`} onClick={() => toggle(d.id)} style={{ position: "absolute", inset: 0 }}>{card}</button> : <><Link href={`/destino/${d.id}`}>{card}</Link><SaveButton className="corner" item={savedCity(d)} /></>}</div>;
        })}</div>
        {!list.length && <p className="note">Ningún destino a esa distancia.</p>}
        <Credits list={list.map(({ d }) => ({ photo: d.photo, name: d.name }))}><p>{climateSource}. Selección y duración recomendada: criterio editorial.</p></Credits>
      </>}
      {tab === "paises" && <div className="list2">{countries.map(([c, l]) => <div className="place" key={c}><button className="row grow" style={{ gap: 14 }} onClick={() => { setCountry(c); setTab("destinos"); }}><Photo photo={l[0].photo} sizes={250} alt="" /><span className="grow"><h3>{c}</h3><span className="small muted clip" style={{ display: "block" }}>{l.map((d) => d.name).join(", ")}</span></span></button></div>)}</div>}
      {tab !== "destinos" && tab !== "paises" && <Highlights cat={tab} key={tab} />}

      {filters && <Modal title="Filtros" onClose={() => setFilters(false)}><div className="stack" style={{ gap: 20 }}>
        <div className="chips" role="group" aria-label="Estilo">{Object.entries(STYLES).map(([k, t]) => <button key={k} className="chip" aria-pressed={styles.includes(k)} onClick={() => setStyles((s) => s.includes(k) ? s.filter((x) => x !== k) : [...s, k])}>{t}</button>)}</div>
        <div className="grid2"><label className="field"><span>Mes</span><select className="input" value={month} onChange={(e) => setMonth(+e.target.value)}>{MONTH.map((m, i) => <option key={m} value={i}>{cap(m)}</option>)}</select></label>
          <label className="field"><span>Temperatura</span><select className="input" value={warmth} onChange={(e) => setWarmth(e.target.value as Warmth)}><option value="igual">Cualquiera</option><option value="fresco">Fresco</option><option value="templado">Templado</option><option value="calor">Calor</option></select></label>
          <div className="field"><span>Salgo desde</span>{prefs.origin ? <div className="input row between">{prefs.origin.name}<button aria-label="Quitar origen" onClick={() => { setPrefs({ origin: undefined }); setMaxKm(20000); }}><X size={17} /></button></div> : <Finder kind="city" label="Ciudad de salida" placeholder="Tu ciudad" onPick={({ city }) => city && setPrefs({ origin: { name: city.name, lat: city.lat, lon: city.lon } })} />}</div>
          {prefs.origin && <label className="field"><span>Distancia máxima</span><select className="input" value={maxKm} onChange={(e) => setMaxKm(+e.target.value)}><option value={20000}>Todo el mundo</option><option value={1500}>1.500 km</option><option value={3500}>3.500 km</option><option value={8000}>8.000 km</option></select></label>}</div>
        <div className="row between"><button className="btn plain" onClick={() => { setStyles([]); setWarmth("igual"); setMaxKm(20000); }}>Quitar filtros</button><button className="btn primary" onClick={() => setFilters(false)}>Ver {list.length}</button></div></div></Modal>}
      {cmp && cmp.length > 1 && !table && <div className="toast" style={{ background: "none", boxShadow: "none" }}><button className="btn primary" style={{ color: "var(--on-accent)" }} onClick={() => setTable(true)}>Comparar {cmp.length}</button></div>}
      {table && cmp && <Compare list={cmp.map((id) => catalog.find((d) => d.id === id)!)} month={month} km={(d) => all.find((m) => m.d.id === d.id)?.km} onClose={() => setTable(false)} />}
    </div>
  );
}

const KEY: Record<Exclude<Tab, "destinos" | "paises">, string> = { lugares: "", barrios: "barrio", experiencias: "experiencias", comer: "comer" };
/** Lugares reales y con foto de todos los destinos del catálogo. */
function Highlights({ cat }: { cat: keyof typeof KEY }) {
  const q = useApi<{ place: Place; city: string; cityId: number }[]>("highlights", { cat: KEY[cat] || undefined });
  if (q.error) return <Failed error={q.error} retry={q.retry} />;
  if (!q.data) return <Loading text="Cargando lugares" />;
  if (!q.data.length) return <p className="note">Nada documentado con foto todavía.</p>;
  return <><div className="gallery">{q.data.map(({ place: p, city }) => <div className="tile" key={p.id}><button style={{ position: "absolute", inset: 0 }} onClick={() => openPlace(p)}><Photo photo={p.photo} sizes={960} alt={p.name}><div className="over"><h3>{p.name}</h3><span className="small">{CATEGORY[p.category]} · {city}</span></div></Photo></button><SaveButton className="corner" item={savedPlace(p)} /></div>)}</div>
    <Credits list={q.data.map(({ place: p }) => ({ photo: p.photo, name: p.name }))}><p>Lugares de Wikidata y Wikipedia, ordenados por notoriedad.</p></Credits></>;
}

function Compare({ list, month, km, onClose }: { list: CatalogDestination[]; month: number; km: (d: CatalogDestination) => number | undefined; onClose: () => void }) {
  const rows: [string, (d: CatalogDestination) => string][] = [
    [cap(MONTH[month]), (d) => `${d.climate![month].lo}–${d.climate![month].hi} °C`],
    ["Días con lluvia", (d) => String(d.climate![month].wet)],
    ["Mes más seco", (d) => cap(MONTH[d.climate!.reduce((b, m, i, a) => (m.wet < a[b].wet ? i : b), 0)])],
    ["Duración", (d) => `${d.days} días`],
    ["Estilo", (d) => d.tags.map((t) => STYLES[t]).join(", ")],
    ["Hora local", (d) => offset(d.tz)],
    ...(list.some((d) => km(d) !== undefined) ? [["Distancia", (d: CatalogDestination) => `${Math.round(km(d) ?? 0).toLocaleString("es")} km`] as [string, (d: CatalogDestination) => string]] : []),
  ];
  return (
    <Modal title="Comparar" wide onClose={onClose}><div className="scroll-x"><table className="table" style={{ minWidth: 110 + list.length * 150 }}>
      <thead><tr><td />{list.map((d) => <th key={d.id} scope="col"><Photo photo={d.photo} sizes={500} alt=""><div style={{ height: 96 }} /></Photo><Link className="link" style={{ display: "block", marginTop: 9, fontSize: "1.05rem" }} href={`/destino/${d.id}`}>{d.name}</Link></th>)}</tr></thead>
      <tbody>{rows.map(([t, f]) => <tr key={t}><th scope="row">{t}</th>{list.map((d) => <td key={d.id} className="num small">{f(d)}</td>)}</tr>)}</tbody>
    </table></div></Modal>
  );
}
