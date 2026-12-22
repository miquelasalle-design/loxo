"use client";
import { ArrowRight, ChevronRight } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { InstallHint } from "@/components/Install";
import { Credits, Finder, Photo, SaveButton } from "@/components/ui";
import { catalog, climateSource, match, MONTH, savedCity } from "@/lib/catalog";
import { addDays, diffDays, fmtDate, fmtTime, nowIn } from "@/lib/geo";
import { useStore } from "@/lib/store";
import { currentTrip } from "@/lib/tripops";
import type { City } from "@/lib/types";

const Globe = dynamic(() => import("@/components/Globe"), { ssr: false });
const FEATURED = catalog.filter((d) => d.photo.w >= 2000 && d.photo.w > d.photo.h);
const START = Math.max(0, FEATURED.findIndex((d) => d.name === "Lisboa"));
const short = (d: string) => fmtDate(d, { day: "numeric", month: "short" });

export default function Home() {
  const router = useRouter(), { trips, prefs, ready } = useStore();
  const [i, setI] = useState(START), [touched, setTouched] = useState(false);
  const [city, setCity] = useState<City>(), [from, setFrom] = useState(""), [to, setTo] = useState(""), [when, setWhen] = useState(false), [today, setToday] = useState("");
  useEffect(() => setToday(nowIn(Intl.DateTimeFormat().resolvedOptions().timeZone).date), []);
  // El globo gira solo hasta que alguien lo toca, y nunca con movimiento reducido.
  useEffect(() => {
    if (touched || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => { if (!document.hidden) setI((x) => (x + 7) % FEATURED.length); }, 6500);
    return () => clearInterval(t);
  }, [touched]);
  const d = FEATURED[i], month = today ? +today.slice(5, 7) - 1 : undefined;
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const p = new URLSearchParams();
    if (city) p.set("ciudad", String(city.id));
    if (from) p.set("desde", from);
    if (to > from) p.set("hasta", to);
    router.push(city || from ? `/nuevo?${p}` : "/nuevo");
  };
  const { next, now } = useMemo(() => currentTrip(trips), [trips]), days = next && today ? diffDays(today, next.brief.start) : 0;
  const nowDay = now?.days.find((x) => x.date === nowIn(now.brief.stops[x.stop].city.tz).date), upcoming = nowDay?.items.find((x) => !x.done && x.place);
  const season = useMemo(() => month === undefined ? [] : catalog.map((x) => match(x, { styles: prefs.interests.includes("naturaleza") ? ["naturaleza"] : [], month, warmth: "templado", origin: prefs.origin })).sort((a, b) => b.value - a.value).slice(0, 8), [month, prefs]);
  const picks = useMemo(() => [2, 9, 16, 21, 27, 33].map((n) => FEATURED[n % FEATURED.length]).filter((x, k, a) => a.indexOf(x) === k), []);

  return (
    <>
      <InstallHint />
      <section className="hero">
        <div className="hero-globe" onPointerDown={() => setTouched(true)}><Globe items={FEATURED} active={i} onActive={(n) => { setTouched(true); setI(n); }} /></div>
        <div className="hero-top">
          <h1>¿A dónde vamos?</h1>
          <form className="finder glass" onSubmit={go}>
            <Finder bare kind="city" label="Destino" placeholder="Ciudad" onPick={(r) => { setCity(r.city); if (!from) setWhen(true); }} />
            <button type="button" className={`when num ${from ? "set" : ""}`} aria-expanded={when} onClick={() => setWhen(!when)}>{from ? `${short(from)}${to ? ` – ${short(to)}` : ""}` : "Fechas"}</button>
            <button className="round" style={{ background: "var(--accent)", color: "var(--on-accent)" }} aria-label="Crear viaje"><ArrowRight size={20} /></button>
            {when && <div className="pop stack">
              <div className="row"><label className="field"><span>Llegada</span><input className="input" type="date" min={today} value={from} onChange={(e) => { setFrom(e.target.value); if (!to || to <= e.target.value) setTo(e.target.value ? addDays(e.target.value, 3) : ""); }} /></label>
                <label className="field"><span>Salida</span><input className="input" type="date" min={from || today} value={to} onChange={(e) => setTo(e.target.value)} /></label></div>
              <button type="button" className="btn" onClick={() => setWhen(false)}>Listo</button></div>}
          </form>
        </div>
        <Link href={`/destino/${d.id}`} className="plate glass" key={d.id} data-new><Photo photo={d.photo} sizes={250} alt="" eager /><div><h3>{d.name}</h3><p className="small muted clip">{d.country}</p></div><ChevronRight size={19} color="var(--ink-2)" style={{ marginLeft: 6 }} /></Link>
      </section>

      <div className="wrap" style={{ paddingBottom: "calc(var(--tab) + 80px)" }}>
        {ready && next && <section className="section" aria-label="Tu próximo viaje" style={{ marginTop: 44 }}>
          <Link href={`/viaje/${next.id}${now ? "?ver=hoy" : ""}`} className="next"><Photo photo={next.cover} sizes={960} alt={next.title} />
            <div><div><p className="muted">{now ? "En curso" : "Tu próximo viaje"}</p><h2 style={{ fontSize: "clamp(1.6rem,3vw,2.3rem)", marginTop: 6 }}>{next.title}</h2></div>
              {now ? <p>{upcoming ? <><span className="muted">Después</span><br /><b style={{ fontWeight: 580 }}>{upcoming.title}</b>, <span className="num">{fmtTime(upcoming.start)}</span></> : "Hoy no queda nada pendiente."}</p>
                : <p className="num"><b className="big">{days}</b> <span className="muted">{days === 1 ? "día" : "días"}</span></p>}
              <p className="small muted num">{short(next.brief.start)} – {short(next.days[next.days.length - 1].date)}</p></div></Link>
        </section>}

        <section className="section">
          <div className="head"><h2>Destinos</h2><Link className="link" href="/explorar">Explorar</Link></div>
          <div className="gallery">{picks.map((x) => <div className="tile" key={x.id}><Link href={`/destino/${x.id}`}><Photo photo={x.photo} sizes={960} alt={`${x.photo.subject}, ${x.name}`}><div className="over"><h3>{x.name}</h3><span className="small">{x.country}</span></div></Photo></Link><SaveButton className="corner" item={savedCity(x)} /></div>)}</div>
        </section>

        {month !== undefined && <section className="section">
          <div className="head"><h2>Buen tiempo en {MONTH[month]}</h2></div>
          <div className="rail">{season.map(({ d: x }) => <Link key={x.id} href={`/destino/${x.id}`}><Photo photo={x.photo} sizes={500} alt={`${x.photo.subject}, ${x.name}`} /><div className="row between" style={{ marginTop: 10 }}><h3>{x.name}</h3><span className="num muted">{x.climate![month].hi}°</span></div></Link>)}</div>
        </section>}
        <Credits list={[...picks, ...season.map((s) => s.d), d].map((x) => ({ photo: x.photo, name: x.name }))}><p>Selección editorial de Loxo. {climateSource}: clima histórico, no previsión.</p></Credits>
      </div>
    </>
  );
}
