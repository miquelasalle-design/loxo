"use client";
import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Finder, Spinner, Stepper } from "@/components/ui";
import { asCity, byId } from "@/lib/catalog";
import { api, generate, money } from "@/lib/client";
import { CURRENCIES } from "@/lib/currency";
import { addDays, diffDays, fmtDate, nowIn, parseTime } from "@/lib/geo";
import { parseAmount } from "@/lib/money";
import { packingList } from "@/lib/packing";
import { saveTrip, useStore } from "@/lib/store";
import type { Booking, City, Interest, Pace, Place, Stop, TripBrief } from "@/lib/types";

const INTERESTS: [Interest, string][] = [["historia", "Historia"], ["museos", "Museos"], ["arquitectura", "Arquitectura"], ["barrios", "Barrios"], ["gastronomia", "Gastronomía"], ["naturaleza", "Naturaleza"], ["miradores", "Miradores"], ["playa", "Playa"], ["ocio", "Ocio"]];
const PACES: [Pace, string, string][] = [["relajado", "Relajado", "3 visitas al día"], ["equilibrado", "Equilibrado", "4 visitas al día"], ["completo", "Completo", "6 visitas al día"]];
const STEPS = 6;

export default function Page() { return <Suspense><Wizard /></Suspense>; }

function Wizard() {
  const sp = useSearchParams(), router = useRouter(), { prefs, ready } = useStore();
  const [step, setStep] = useState(0), [stops, setStops] = useState<Stop[]>([]), [today, setToday] = useState("");
  const [start, setStart] = useState(sp.get("desde") ?? ""), [end, setEnd] = useState(sp.get("hasta") ?? "");
  const [arrival, setArrival] = useState("11:00"), [departure, setDeparture] = useState("18:00"), [dayStart, setDayStart] = useState("09:30");
  const [adults, setAdults] = useState(2), [children, setChildren] = useState(0), [budget, setBudget] = useState(""), [currency, setCurrency] = useState("EUR");
  const [interests, setInterests] = useState<Interest[]>([]), [pace, setPace] = useState<Pace>("equilibrado"), [walk, setWalk] = useState(8);
  const [must, setMust] = useState<Place[]>([]), [avoid, setAvoid] = useState<Place[]>([]), [books, setBooks] = useState<Booking[]>([]);
  const [progress, setProgress] = useState<string[]>(), [error, setError] = useState("");
  const top = useRef<HTMLHeadingElement>(null), reservas = sp.get("modo") === "reservas";

  useEffect(() => setToday(nowIn(Intl.DateTimeFormat().resolvedOptions().timeZone).date), []);
  useEffect(() => { if (ready) { setCurrency(prefs.currency); setPace(prefs.pace); setInterests(prefs.interests); setWalk(prefs.maxWalkKm); } }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = Number(sp.get("ciudad"));
    if (!id) return;
    const c = byId(id);
    if (c) setStops([{ city: asCity(c), nights: 3 }]); else api<City>("city", { id }).then((x) => setStops([{ city: x, nights: 3 }]), (e) => setError(e.message));
  }, [sp]);

  const total = start && end ? diffDays(start, end) : 0;
  /** Reparte las noches entre ciudades cuando cambian fechas o paradas. */
  const spread = (list: Stop[], n: number) => { const b = Math.floor(n / list.length), r = n % list.length; return list.map((s, i) => ({ ...s, nights: Math.max(0, b + (i < r ? 1 : 0)) })); };
  const setCities = (l: Stop[]) => setStops(total && l.length ? spread(l, total) : l);
  const setDates = (a: string, b: string) => { const e = a && (!b || b <= a) ? addDays(a, 3) : b; setStart(a); setEnd(e); if (a && e && stops.length) setStops(spread(stops, diffDays(a, e))); };
  useEffect(() => { if (start && end && stops.length && stops.reduce((n, s) => n + s.nights, 0) !== total) setStops(spread(stops, total)); }, [stops.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const problem = [
    stops.length ? "" : "Elige al menos un destino.",
    !start || !end ? "Indica las fechas de llegada y salida." : start < today ? "La llegada no puede ser anterior a hoy." : total < 1 ? "El viaje debe durar al menos una noche." : total > 60 ? "El máximo son 60 noches." : stops.length > total ? "Hay más ciudades que noches." : "",
    adults + children < 1 ? "Indica al menos un viajero." : "", "", "", "",
  ][step];
  const move = (n: number) => { setStep(n); setError(""); requestAnimationFrame(() => { scrollTo({ top: 0 }); top.current?.focus(); }); };
  const people = `${adults} ${adults === 1 ? "adulto" : "adultos"}${children ? ` y ${children} ${children === 1 ? "menor" : "menores"}` : ""}`;

  const run = async () => {
    setError(""); setProgress([]);
    const brief: TripBrief = { stops, start, arrival: parseTime(arrival), departure: parseTime(departure), adults, children, pace, interests, maxWalkKm: walk, dayStart: parseTime(dayStart), must, avoid: avoid.map((p) => p.id), budget: parseAmount(budget) || undefined, currency };
    try {
      const r = await generate(brief, (s) => setProgress((p) => [...(p ?? []), s]));
      const id = crypto.randomUUID(), now = new Date().toISOString(), c = byId(stops[0].city.id);
      const names = stops.map((s) => s.city.name);
      saveTrip({
        id, title: names.length > 1 ? `${names.slice(0, -1).join(", ")} y ${names.at(-1)}` : names[0], createdAt: now, updatedAt: now, brief, days: r.days, pool: r.pool,
        bookings: [...books, ...stops.flatMap((s, i): Booking[] => (!s.lodging ? [] : [{ id: crypto.randomUUID(), kind: "hotel", title: s.lodging.name, date: addDays(start, stops.slice(0, i).reduce((n, x) => n + x.nights, 0)), status: "pendiente", notes: s.lodging.address }]))],
        expenses: [], checklist: packingList(brief), journal: [], people: ["Yo"], cover: c?.photo ?? r.pool.find((p) => p.photo)?.photo,
      });
      if (r.warnings.length) sessionStorage.setItem(`avisos:${id}`, JSON.stringify(r.warnings));
      router.push(`/viaje/${id}`);
    } catch (e) { setError(e instanceof Error ? e.message : "No se ha podido generar."); setProgress(undefined); }
  };

  if (progress) return (
    <div className="wrap page"><div className="empty" role="status" style={{ minHeight: "62dvh", alignContent: "center" }}><h1 style={{ fontSize: "clamp(1.8rem,4vw,3rem)" }}>Trazando tu ruta</h1>
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 10, justifyItems: "start" }}>{progress.map((s, i) => <li key={i} className="row">{i < progress.length - 1 ? <Check size={18} color="var(--ok)" /> : <Spinner />}{s}</li>)}</ul></div></div>
  );

  return (
    <div className="wrap page">
      <div className="wiz">
        <div className="bars" role="img" aria-label={`Paso ${step + 1} de ${STEPS}`}>{Array.from({ length: STEPS }, (_, i) => <i key={i} className={i <= step ? "on" : ""} />)}</div>
        <h1 ref={top} tabIndex={-1} style={{ fontSize: "clamp(1.9rem,4vw,2.9rem)", margin: "0 0 26px", outline: "none" }}>{["¿A dónde vas?", "¿Cuándo?", "¿Quién va y dónde duerme?", "¿Cómo te gusta viajar?", "¿Algo que no puede faltar?", "Todo listo"][step]}</h1>

        {step === 0 && <div className="stack lg">
          <Finder key={stops.length} autoFocus kind="city" label="Añadir ciudad" placeholder={stops.length ? "Añadir otra ciudad" : "Escribe una ciudad"} onPick={({ city }) => { if (city && !stops.some((s) => s.city.id === city.id) && stops.length < 8) setCities([...stops, { city, nights: 3 }]); }} />
          {stops.map((s) => <div key={s.city.id} className="row between"><span style={{ fontSize: "1.3rem", letterSpacing: "-.02em" }}><b style={{ fontWeight: 620 }}>{s.city.name}</b> <span className="muted">{s.city.country}</span></span><button className="icon-btn" aria-label={`Quitar ${s.city.name}`} onClick={() => setCities(stops.filter((x) => x !== s))}><X size={18} /></button></div>)}
          {!stops.length && <a className="link" href="/explorar">Aún no lo sé</a>}
        </div>}

        {step === 1 && <div className="stack lg">
          <div className="grid2" style={{ gridTemplateColumns: "1fr 1fr" }}><label className="field"><span>Llegada</span><input className="input" type="date" min={today} value={start} onChange={(e) => setDates(e.target.value, end)} /></label><label className="field"><span>Hora de llegada</span><input className="input" type="time" value={arrival} onChange={(e) => e.target.value && setArrival(e.target.value)} /></label>
            <label className="field"><span>Salida</span><input className="input" type="date" min={start ? addDays(start, 1) : today} value={end} onChange={(e) => setDates(start, e.target.value)} /></label><label className="field"><span>Hora de salida</span><input className="input" type="time" value={departure} onChange={(e) => e.target.value && setDeparture(e.target.value)} /></label></div>
          {stops.length > 1 && total > 0 && <div className="stack"><h3>Noches por ciudad</h3>{stops.map((s, i) => <div key={s.city.id} className="row between"><span>{s.city.name}</span><Stepper label={`Noches en ${s.city.name}`} value={s.nights} min={1} max={total - stops.length + 1} onChange={(n) => {
            const other = i === stops.length - 1 ? i - 1 : i + 1, d = n - s.nights;
            if (stops[other].nights - d >= 1) setStops(stops.map((x, j) => (j === i ? { ...x, nights: n } : j === other ? { ...x, nights: x.nights - d } : x)));
          }} /></div>)}</div>}
          <Reservations books={books} setBooks={setBooks} start={start} open={reservas} />
        </div>}

        {step === 2 && <div className="stack lg">
          <div className="row between"><span>Adultos</span><Stepper label="Adultos" min={0} max={20} value={adults} onChange={setAdults} /></div>
          <div className="row between"><span>Menores</span><Stepper label="Menores" max={20} value={children} onChange={setChildren} /></div>
          {stops.map((s, i) => <div key={s.city.id} className="field"><span>Alojamiento en {s.city.name}, si lo tienes</span>{s.lodging ? <div className="input row between"><span className="clip">{s.lodging.name} <span className="muted small">{s.lodging.address}</span></span><button aria-label="Quitar alojamiento" onClick={() => setStops(stops.map((x, j) => (j === i ? { ...x, lodging: undefined } : x)))}><X size={17} /></button></div> : <Finder kind="place" near={s.city} label={`Alojamiento en ${s.city.name}`} placeholder="Nombre del hotel o dirección" onPick={({ place }) => place && setStops(stops.map((x, j) => (j === i ? { ...x, lodging: place } : x)))} />}</div>)}
          <div className="grid2"><label className="field"><span>Presupuesto, opcional</span><input className="input num" inputMode="decimal" placeholder="1200" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d.,]/g, ""))} /></label><label className="field"><span>Moneda</span><select className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label></div>
        </div>}

        {step === 3 && <div className="stack lg">
          <div className="chips" role="group" aria-label="Intereses">{INTERESTS.map(([k, t]) => <button key={k} className="chip" style={{ minHeight: 44 }} aria-pressed={interests.includes(k)} onClick={() => setInterests((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]))}>{t}</button>)}</div>
          <div className="grid2" style={{ gridTemplateColumns: "repeat(3,1fr)", gap: 8 }} role="radiogroup" aria-label="Ritmo">{PACES.map(([k, t, s]) => <button key={k} role="radio" aria-checked={pace === k} className="choice" onClick={() => setPace(k)}>{t}<br /><span className="tiny muted" style={{ fontWeight: 400 }}>{s}</span></button>)}</div>
          <div className="grid2"><label className="field"><span>Hasta {walk} km a pie al día</span><input type="range" min={2} max={16} step={1} value={walk} onChange={(e) => setWalk(+e.target.value)} style={{ accentColor: "var(--accent)", minHeight: 40 }} /></label><label className="field"><span>Empezar el día a las</span><input className="input" type="time" value={dayStart} onChange={(e) => e.target.value && setDayStart(e.target.value)} /></label></div>
        </div>}

        {step === 4 && <div className="stack lg">
          {([["Quiero ir", must, setMust, "Un museo, un restaurante, una calle"], ["Prefiero evitar", avoid, setAvoid, "Un lugar que ya conoces"]] as const).map(([t, l, set, ph]) => <div key={t} className="field"><span>{t}</span><Finder kind="place" near={stops[0]?.city} label={t} placeholder={ph} onPick={({ place }) => place && !l.some((p) => p.id === place.id) && set([...l, place])} /><div className="chips">{l.map((p) => <button key={p.id} className="chip" onClick={() => set(l.filter((x) => x.id !== p.id))} aria-label={`Quitar ${p.name}`}>{p.name} <X size={14} /></button>)}</div></div>)}
        </div>}

        {step === 5 && <div className="group">{([["Destino", stops.map((s) => `${s.city.name} (${s.nights} ${s.nights === 1 ? "noche" : "noches"})`).join(", "), 0], ["Fechas", start && `${fmtDate(start)} a las ${arrival}, hasta ${fmtDate(end)} a las ${departure}`, 1], ["Viajeros", people, 2], ["Alojamiento", stops.map((s) => s.lodging?.name).filter(Boolean).join(", ") || "Sin definir, se parte del centro", 2], ["Presupuesto", budget ? money(parseAmount(budget), currency) : "Sin definir", 2], ["Intereses", interests.map((i) => INTERESTS.find((x) => x[0] === i)![1]).join(", ") || "Un poco de todo", 3], ["Ritmo", `${PACES.find((p) => p[0] === pace)![1]}, hasta ${walk} km a pie al día`, 3], ["Imprescindibles", must.map((p) => p.name).join(", ") || "Ninguno", 4]] as [string, string, number][]).map(([a, b, n]) => <button key={a} onClick={() => move(n)} aria-label={`Cambiar ${a.toLowerCase()}: ${b}`}><span>{a}</span><span className="v" style={{ textAlign: "right" }}>{b}</span></button>)}</div>}

        {error && <p className="note bad" role="alert" style={{ marginTop: 20 }}>{error}</p>}
        <div className="row between" style={{ marginTop: 34 }}>
          {step ? <button className="btn" onClick={() => move(step - 1)}><ArrowLeft size={17} /> Atrás</button> : <span />}
          {step < STEPS - 1 ? <button className="btn primary" onClick={() => (problem ? setError(problem) : move(step + 1))}>Continuar <ArrowRight size={17} /></button> : <button className="btn primary" onClick={run}>Crear viaje</button>}
        </div>
      </div>
    </div>
  );
}

function Reservations({ books, setBooks, start, open }: { books: Booking[]; setBooks: (b: Booking[]) => void; start: string; open: boolean }) {
  const [title, setTitle] = useState(""), [date, setDate] = useState(start), [time, setTime] = useState("");
  return (
    <details open={open}><summary style={{ color: "var(--accent-text)", fontWeight: 540 }}>Ya tengo reservas</summary><div className="stack" style={{ marginTop: 14 }}>
      {books.map((b) => <div key={b.id} className="row between small"><span>{b.title}, {fmtDate(b.date)} {b.time}</span><button className="icon-btn" aria-label={`Quitar ${b.title}`} onClick={() => setBooks(books.filter((x) => x !== b))}><X size={16} /></button></div>)}
      <div className="grid2"><input className="input" aria-label="Nombre de la reserva" placeholder="Vuelo IB 3100" value={title} onChange={(e) => setTitle(e.target.value)} /><input className="input" aria-label="Fecha" type="date" value={date} onChange={(e) => setDate(e.target.value)} /><input className="input" aria-label="Hora" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></div>
      <button className="btn sm" style={{ justifySelf: "start" }} disabled={!title.trim() || !date} onClick={() => { setBooks([...books, { id: crypto.randomUUID(), kind: /vuelo|flight/i.test(title) ? "vuelo" : "otro", title: title.trim(), date, time: time || undefined, status: "reservada" }]); setTitle(""); }}>Añadir reserva</button>
    </div></details>
  );
}
