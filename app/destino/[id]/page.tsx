"use client";
import { Map as MapIcon, Plus } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { openPlace, PlaceRow, savedPlace } from "@/components/PlaceCard";
import { openConverter } from "@/components/Price";
import { Climate, Credits, Empty, Failed, Loading, Photo, SaveButton, SkyIcon, Source } from "@/components/ui";
import { byId, climateSource, MONTH } from "@/lib/catalog";
import { CATEGORY, sky, useApi } from "@/lib/client";
import { currencyOf } from "@/lib/currency";
import { fmtDate } from "@/lib/geo";
import type { CityInfo, CountryInfo, Forecast } from "@/lib/server/providers";
import { useStore } from "@/lib/store";
import type { City, ClimateMonth, Place } from "@/lib/types";

const TABS = [["ver", "Qué ver"], ["comer", "Comer"], ["dormir", "Dormir"], ["cuando", "Cuándo ir"], ["practico", "Práctico"]] as const;
const FOOD = [["restaurante", "Restaurantes"], ["cafe", "Cafés"], ["panaderia", "Panaderías"], ["mercado", "Mercados"], ["bar", "Bares"]] as const;

export default function Destination({ params }: { params: Promise<{ id: string }> }) {
  const id = Number(use(params).id), known = byId(id);
  const cityQ = useApi<City>("city", known || !Number.isFinite(id) ? null : { id });
  const city = known ?? cityQ.data, at = city && { lat: city.lat, lon: city.lon };
  const info = useApi<CityInfo>("cityinfo", city ? { id } : null), sights = useApi<Place[]>("sights", at ?? null), wx = useApi<Forecast>("forecast", at ?? null);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("ver"), [kind, setKind] = useState<string>("restaurante"), [more, setMore] = useState(false), [long, setLong] = useState(false);
  const country = useApi<CountryInfo>("country", tab === "practico" && city?.cc ? { cc: city.cc } : null);
  const clim = useApi<{ months: ClimateMonth[]; source: string }>("climate", at && !known?.climate && tab === "cuando" ? at : null);
  const food = useApi<Place[]>("pois", at && (tab === "comer" || tab === "dormir") ? { ...at, kind: tab === "dormir" ? "hotel" : kind, r: 1500 } : null);

  if (!Number.isFinite(id) || cityQ.error) return <div className="wrap page"><Empty title="No encontramos este destino" text={cityQ.error}><Link className="btn primary" href="/explorar">Explorar</Link></Empty></div>;
  if (!city || !at) return <div className="wrap page"><Loading text="Abriendo" /></div>;
  const hero = known?.photo ?? info.data?.photo, months = known?.climate ?? clim.data?.months, all = sights.data ?? [], photos = all.filter((p) => p.photo), lead = photos.slice(0, 9), rest = all.filter((p) => !lead.includes(p));
  const best = months && [...months.keys()].filter((i) => months[i].wet <= 9 && months[i].hi >= 18 && months[i].hi <= 28);
  return (
    <>
      <Photo photo={hero} alt={known ? `${known.photo.subject}, ${city.name}` : city.name} eager className="cover"><div className="over"><h1 style={{ fontSize: "clamp(2.8rem,8vw,5.6rem)" }}>{city.name}</h1><p style={{ fontSize: "1.1rem" }}>{[city.admin, city.country].filter(Boolean).join(", ")}</p></div></Photo>
      <div className="wrap" style={{ paddingBlock: "24px calc(var(--tab) + 90px)" }}>
        <div className="row between wrap-x">
          <div className="row"><Link className="btn primary" href={`/nuevo?ciudad=${id}`}><Plus size={18} /> Crear viaje</Link><Link className="btn" aria-label="Ver en el mapa" href={`/mapa?lat=${city.lat}&lon=${city.lon}`}><MapIcon size={19} strokeWidth={1.8} /></Link><SaveButton item={{ id: `city:${id}`, name: city.name, lat: city.lat, lon: city.lon, collection: "Quiero visitar", photo: hero, cityId: id, subtitle: city.country }} /></div>
          {wx.data && <div className="row num" title={`${sky(wx.data.now.code).text}. Open-Meteo`}><SkyIcon code={wx.data.now.code} size={26} /><b style={{ fontSize: "1.5rem", fontWeight: 580 }}>{Math.round(wx.data.now.temp)}°</b></div>}
        </div>
        {info.data?.summary && <div style={{ marginTop: 26, maxWidth: 720 }}><p className={long ? "" : "clamp2"} style={{ fontSize: "1.14rem", maxWidth: "none" }}>{info.data.summary.text}</p>
          <p className="small" style={{ marginTop: 6 }}><button className="link" aria-expanded={long} onClick={() => setLong(!long)}>{long ? "Menos" : "Más"}</button>{long && <span className="muted"> · <a className="link" href={info.data.summary.url} target="_blank" rel="noreferrer">Wikipedia</a>, CC BY-SA{info.data.guide && <> · <a className="link" href={info.data.guide} target="_blank" rel="noreferrer">Guía de Wikivoyage</a></>}</span>}</p></div>}

        <div className="segs" role="tablist" aria-label={city.name} style={{ margin: "40px 0 22px" }}>{TABS.map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{t}</button>)}</div>

        {tab === "ver" && (sights.loading ? <Loading text="Buscando lugares" rows={4} /> : sights.error ? <Failed error={sights.error} retry={sights.retry} /> : !all.length ? <p className="note">Nada documentado cerca. Prueba en el mapa.</p> : <>
          <div className="gallery">{lead.map((p) => <div className="tile" key={p.id}><button style={{ position: "absolute", inset: 0 }} onClick={() => openPlace(p, at)}><Photo photo={p.photo} sizes={960} alt={p.name}><div className="over"><h3>{p.name}</h3><span className="small">{CATEGORY[p.category]}</span></div></Photo></button><SaveButton className="corner" item={savedPlace(p)} /></div>)}</div>
          {rest.length > 0 && <div className="list2" style={{ marginTop: 24 }}>{(more ? rest : rest.slice(0, 6)).map((p) => <PlaceRow key={p.id} p={p} near={at} />)}</div>}
          {rest.length > 6 && <button className="btn" style={{ marginTop: 20 }} onClick={() => setMore(!more)}>{more ? "Ver menos" : `Ver ${rest.length - 6} más`}</button>}
          <Credits list={[{ photo: hero, name: city.name }, ...photos.map((p) => ({ photo: p.photo, name: p.name }))]}><p>Lugares de Wikidata y Wikipedia, ordenados por notoriedad.</p></Credits></>)}

        {(tab === "comer" || tab === "dormir") && <>
          {tab === "comer" && <div className="chips scroll" role="group" aria-label="Tipo" style={{ marginBottom: 14 }}>{FOOD.map(([k, t]) => <button key={k} className="chip" aria-pressed={k === kind} onClick={() => setKind(k)}>{t}</button>)}</div>}
          {food.loading ? <Loading text="Buscando" /> : food.error ? <Failed error={food.error} retry={food.retry} /> : !food.data?.length ? <p className="note">Nada documentado en el centro.</p> : <><div className="list2">{food.data.slice(0, 24).map((p) => <PlaceRow key={p.id} p={p} near={at} />)}</div><p className="small muted" style={{ marginTop: 18 }}>A menos de 1,5 km del centro, según OpenStreetMap. No publica precios ni valoraciones.</p></>}</>}

        {tab === "cuando" && (months ? <div style={{ maxWidth: 760 }}>{best && best.length > 0 && best.length < 12 && <p style={{ fontSize: "1.3rem", fontWeight: 580, letterSpacing: "-.02em", marginBottom: 22 }}>Suave y con poca lluvia en {best.map((i) => MONTH[i]).join(", ").replace(/, ([^,]*)$/, " y $1")}.</p>}<Climate months={months} active={new Date().getMonth()} source={known ? climateSource : clim.data!.source} />{known && <p className="muted" style={{ marginTop: 16 }}>Duración recomendada: {known.days} días.</p>}
          {wx.data && <div className="row between num" style={{ marginTop: 28, overflowX: "auto" }}>{wx.data.days.slice(0, 7).map((x) => <div key={x.date} style={{ textAlign: "center" }} className="small"><span className="muted">{fmtDate(x.date, { weekday: "short" })}</span><div style={{ margin: "6px 0", display: "grid", justifyItems: "center" }}><SkyIcon code={x.code} /></div>{x.hi}° <span className="muted">{x.lo}°</span></div>)}</div>}</div>
          : clim.error ? <Failed error={clim.error} retry={clim.retry} /> : <Loading text="Calculando el clima" rows={2} />)}

        {tab === "practico" && <Practical q={country} city={city} />}
      </div>
    </>
  );
}

function Practical({ q, city }: { q: ReturnType<typeof useApi<CountryInfo>>; city: City }) {
  const mine = useStore().prefs.currency, local = currencyOf(city.cc);
  if (q.loading) return <Loading text="Consultando" rows={2} />;
  if (!q.data) return <Failed error={q.error ?? "Sin datos del país."} retry={q.retry} />;
  const c = q.data, today = new Date().toISOString().slice(0, 10);
  const rows: [string, string | undefined][] = [
    ["Idioma", c.languages.join(", ")], ["Hora local", new Date().toLocaleTimeString("es", { timeZone: city.tz, hour: "2-digit", minute: "2-digit" })], ["Enchufes", c.plugs.join(", ")], ["Emergencias", c.emergency.join(", ")], ["Prefijo", c.calling], ["Se conduce por la", c.side],
    ["Próximo festivo", c.holidays.filter((h) => h.date >= today).slice(0, 1).map((h) => `${h.name}, ${fmtDate(h.date, { day: "numeric", month: "long" })}`)[0]],
  ];
  return (
    <div className="stack" style={{ maxWidth: 640 }}>
      <div className="group">{local && <button onClick={() => openConverter(10, local, mine)}><span>Moneda</span><span className="v">{c.currency ?? local} ({local})</span></button>}{rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><span>{k}</span><span className="v" style={{ textAlign: "right" }}>{v}</span></div>)}
        <a href="https://www.exteriores.gob.es/es/ServiciosAlCiudadano/Paginas/Recomendaciones-de-viaje.aspx" target="_blank" rel="noreferrer"><span>Requisitos de entrada</span><span className="v link">Exteriores</span></a></div>
      <Source source={{ provider: "Wikidata, OpenHolidays y Nager.Date", status: "consultado", ref: c.source }} />
    </div>
  );
}
