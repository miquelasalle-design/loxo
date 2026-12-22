"use client";
import { ArrowLeftRight, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { openConverter, Price, RateNote } from "@/components/Price";
import { Modal, toast } from "@/components/ui";
import { money } from "@/lib/client";
import { convert, CURRENCIES, currencyOf, rateDate } from "@/lib/currency";
import { useRates } from "@/lib/fx";
import { fmtDate, nowIn } from "@/lib/geo";
import { balances, parseAmount, settle } from "@/lib/money";
import { undoTrip, updateTrip } from "@/lib/store";
import { comparePasses, FARES, rideCost, ridesOf } from "@/lib/transport";
import type { Expense, ExpenseCategory, Trip } from "@/lib/types";

const CATS: Record<ExpenseCategory, string> = { vuelos: "Vuelos", alojamiento: "Alojamiento", transporte: "Transporte", restaurantes: "Restaurantes", actividades: "Actividades", compras: "Compras", seguros: "Seguros", otros: "Otros" };
const round = (n: number) => Math.round(n * 100) / 100;
const H = ({ children }: { children: React.ReactNode }) => <h2 style={{ fontSize: "1.2rem" }}>{children}</h2>;

export function Budget({ trip }: { trip: Trip }) {
  const cur = trip.brief.currency, total = trip.brief.budget, fx = useRates(), people = Math.max(1, trip.brief.adults + trip.brief.children);
  const today = nowIn(trip.brief.stops[0].city.tz).date, locals = [...new Set(trip.brief.stops.map((s) => currencyOf(s.city.cc)).filter((c): c is string => !!c))], other = locals.find((c) => c !== cur);
  const [adding, setAdding] = useState(false), [group, setGroup] = useState(false), [passes, setPasses] = useState<number>();
  const sum = (l: Expense[]) => l.reduce((s, e) => s + e.converted, 0), real = trip.expenses.filter((e) => !e.planned), plan = trip.expenses.filter((e) => e.planned);

  // Transporte del itinerario: solo lo que queda por delante y tiene un precio conocido.
  const rides = ridesOf(trip).filter((r) => r.date >= today), cost = rideCost(rides);
  const inCur = (l: typeof rides) => [...rideCost(l).by].reduce((s, [c, n]) => s + (convert(fx.data, n * people, c, cur) ?? 0), 0);
  const transit = round(inCur(rides)), spent = sum(real), planned = sum(plan) + transit, all = spent + planned, scale = Math.max(total ?? 0, all, 1), rest = total !== undefined ? total - all : undefined;
  const local = other && convert(fx.data, Math.abs(rest ?? all), cur, other);

  const byCat = (Object.keys(CATS) as ExpenseCategory[]).map((c) => ({ c, real: sum(real.filter((e) => e.category === c)), plan: sum(plan.filter((e) => e.category === c)) + (c === "transporte" ? transit : 0) })).filter((x) => x.real + x.plan > 0).sort((a, b) => b.real + b.plan - a.real - a.plan), top = Math.max(...byCat.map((x) => x.real + x.plan), 1);
  const byDay = trip.days.map((d) => ({ d, n: sum(trip.expenses.filter((e) => e.date === d.date)) + inCur(rides.filter((r) => r.date === d.date)) })).filter((x) => x.n > 0);
  const pays = settle(balances(trip.expenses, trip.people)), options = trip.brief.stops.map((_, i) => comparePasses(trip, i));
  return (
    <div className="stack" style={{ gap: 34 }}>
      <section className="stack">
        <p className="muted">{rest === undefined ? "Previsto y gastado" : rest >= 0 ? "Te quedan" : "Te has pasado por"}</p>
        <div className="row wrap-x" style={{ alignItems: "baseline" }}><b className="big num">{money(round(Math.abs(rest ?? all)), cur)}</b>{local ? <button className="price muted" onClick={() => openConverter(round(Math.abs(rest ?? all)), cur, other)}>≈ {money(Math.round(local), other!)}</button> : null}</div>
        <div className="meter" role="img" aria-label={`Gastado ${money(spent, cur)}, previsto ${money(planned, cur)}`}><i className={rest !== undefined && rest < 0 ? "over" : ""} style={{ width: `${(spent / scale) * 100}%` }} /><i className="plan" style={{ width: `${(planned / scale) * 100}%` }} /></div>
        <div className="row between small num"><span>Gastado {money(round(spent), cur)}</span><span className="muted">Previsto {money(round(planned), cur)}</span></div>
        <div className="row"><button className="btn primary" onClick={() => setAdding(true)}><Plus size={18} /> Gasto</button><button className="btn" onClick={() => openConverter(10, other ?? (cur === "USD" ? "EUR" : "USD"), cur)}><ArrowLeftRight size={17} strokeWidth={1.8} /> Conversor</button></div>
      </section>

      <div className="group"><label><span>Presupuesto</span><span className="v"><input key={total} className="num" style={{ width: 110, maxWidth: "none" }} inputMode="decimal" defaultValue={total ? String(total).replace(".", ",") : ""} placeholder="Sin definir" onBlur={(e) => { const n = parseAmount(e.target.value) || undefined; if (n !== total) updateTrip(trip.id, (t) => ({ ...t, brief: { ...t.brief, budget: n } })); }} />{cur}</span></label>
        {total ? <div><span>Por persona</span><span className="v num">{money(round(total / people), cur)}</span></div> : null}
        {total ? <div><span>Por día</span><span className="v num">{money(round(total / trip.days.length), cur)}</span></div> : null}
        <button onClick={() => setGroup(true)}><span>Repartir gastos</span><span className="v">{trip.people.length > 1 ? `${trip.people.length} personas` : "Solo yo"}</span></button></div>

      {rides.length > 0 && <section className="stack"><H>Transporte público</H>
        {[...cost.by].map(([c, n]) => <div key={c} className="group"><div><span>Por persona</span><span className="v"><Price amount={n} currency={c} /></span></div>{people > 1 && <div><span>{people} personas</span><span className="v"><Price amount={round(n * people)} currency={c} /></span></div>}</div>)}
        <p className="small muted">{cost.count} {cost.count === 1 ? "trayecto" : "trayectos"} por delante, a tarifa de adulto.{cost.missing > 0 && ` ${cost.missing} sin precio disponible: no ${cost.missing === 1 ? "está sumado" : "están sumados"}.`}</p>
        {options.map((o, i) => o && <button key={i} className="btn" style={{ justifySelf: "start" }} onClick={() => setPasses(i)}>Billetes y abonos en {trip.brief.stops[i].city.name}</button>)}</section>}

      {byCat.length > 0 && <section className="stack"><H>En qué</H>{byCat.map((x) => <div key={x.c}><div className="row between small" style={{ marginBottom: 5 }}><span>{CATS[x.c]}</span><span className="num">{money(round(x.real + x.plan), cur)}</span></div><div className="meter" style={{ background: "none", width: `${((x.real + x.plan) / top) * 100}%`, minWidth: 8 }}><i style={{ flex: x.real }} /><i className="plan" style={{ flex: x.plan }} /></div></div>)}<p className="tiny muted">Oscuro, pagado. Azul, previsto.</p></section>}
      {byDay.length > 1 && <details><summary style={{ fontWeight: 580 }}>Por día</summary><div className="group" style={{ marginTop: 10 }}>{byDay.map(({ d, n }) => <div key={d.date}><span>{fmtDate(d.date)}</span><span className="v num">{money(round(n), cur)}</span></div>)}</div></details>}

      {trip.expenses.length > 0 && <section><H>Movimientos</H>{[...trip.expenses].sort((a, b) => b.date.localeCompare(a.date)).map((e) => <div key={e.id} className="place"><span className="grow"><h3>{e.title}</h3><span className="small muted">{[fmtDate(e.date), CATS[e.category], e.planned ? "previsto" : trip.people.length > 1 && e.paidBy].filter(Boolean).join(" · ")}</span></span>
        <span className="num" style={{ textAlign: "right" }}>{e.currency !== cur ? <button className="price" title={e.rateDate ? `Cambio del ${fmtDate(e.rateDate, { day: "numeric", month: "long" })}` : undefined} onClick={() => openConverter(e.amount, e.currency, cur)}>{money(e.amount, e.currency)}<br /><span className="alt small">≈ {money(e.converted, cur)}</span></button> : money(e.amount, cur)}</span>
        <button className="icon-btn" aria-label={`Eliminar ${e.title}`} onClick={() => { updateTrip(trip.id, (t) => ({ ...t, expenses: t.expenses.filter((x) => x.id !== e.id) })); toast("Gasto eliminado", { label: "Deshacer", run: () => undoTrip(trip.id) }); }}><Trash2 size={18} strokeWidth={1.8} /></button></div>)}</section>}

      {adding && <AddExpense trip={trip} local={locals[0] ?? cur} onClose={() => setAdding(false)} />}
      {group && <Modal title="Repartir gastos" onClose={() => setGroup(false)}><Group trip={trip} pays={pays} /></Modal>}
      {passes !== undefined && options[passes] && <Passes c={options[passes]!} onClose={() => setPasses(undefined)} />}
    </div>
  );
}

function Passes({ c, onClose }: { c: NonNullable<ReturnType<typeof comparePasses>>; onClose: () => void }) {
  const cur = c.fares.currency;
  return (
    <Modal title="Billetes y abonos" onClose={onClose}><div className="stack">
      <div className="row between"><span>{c.rides} {c.rides === 1 ? "billete suelto" : "billetes sueltos"}</span><b><Price amount={c.singles} currency={cur} /></b></div>
      <div className="group" style={{ background: "var(--fill)" }}>{c.options.map((o) => <div key={o.pass.name} style={{ alignItems: "start" }}><span>{o.pass.kind !== "tope" && o.units > 1 ? `${o.units} × ` : ""}{o.pass.name}<br /><span className="tiny muted">{o.pass.note}</span></span><span style={{ textAlign: "right" }}><Price amount={o.cost} currency={cur} only /><br /><span className={`tag ${o.diff > 0 ? "ok" : ""}`} style={{ whiteSpace: "nowrap" }}>{o.diff > 0 ? `Ahorras ${money(o.diff, cur)}` : o.diff < 0 ? `${money(-o.diff, cur)} más` : "Igual"}</span></span></div>)}</div>
      <p className="small muted">Por persona, con los trayectos de tu itinerario{c.left > 0 && `, menos ${c.left} que podría${c.left > 1 ? "n" : ""} quedar fuera de zona`}. Tarifas de <a className="link" href={c.fares.url} target="_blank" rel="noreferrer">{c.fares.source}</a>, consultadas el {fmtDate(FARES.checked, { day: "numeric", month: "long", year: "numeric" })}.</p>
    </div></Modal>
  );
}

function AddExpense({ trip, local, onClose }: { trip: Trip; local: string; onClose: () => void }) {
  const cur = trip.brief.currency, { data } = useRates(), today = nowIn(trip.brief.stops[0].city.tz).date;
  const [f, set] = useState({ title: "", amount: "", currency: local, category: "restaurantes" as ExpenseCategory, date: trip.days.some((d) => d.date === today) ? today : trip.brief.start, planned: false, paidBy: trip.people[0] }), [err, setErr] = useState("");
  const n = parseAmount(f.amount) || 0, v = convert(data, n, f.currency, cur);
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!(n > 0)) return setErr("Escribe un importe mayor que cero.");
    if (!f.title.trim()) return setErr("Escribe un concepto.");
    if (v === undefined) return setErr(`No hay cambio disponible para ${f.currency}. Anótalo en ${cur}.`);
    updateTrip(trip.id, (t) => ({ ...t, expenses: [{ id: crypto.randomUUID(), title: f.title.trim(), category: f.category, amount: n, currency: f.currency, converted: round(v), rateDate: f.currency === cur ? undefined : rateDate(data, f.currency, cur), date: f.date, planned: f.planned, paidBy: f.planned ? undefined : f.paidBy }, ...t.expenses] }));
    toast("Gasto guardado"); onClose();
  };
  return (
    <Modal title="Nuevo gasto" onClose={onClose}><form className="stack" onSubmit={save}>
      <div className="row"><input className="input num" style={{ fontSize: "1.7rem", fontWeight: 600, minHeight: 60 }} autoFocus aria-label="Importe" placeholder="0" inputMode="decimal" value={f.amount} onChange={(e) => set({ ...f, amount: e.target.value.replace(/[^\d.,]/g, "") })} /><select className="input" style={{ width: 104, fontWeight: 600 }} aria-label="Moneda" value={f.currency} onChange={(e) => set({ ...f, currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></div>
      {f.currency !== cur && <div>{n > 0 && v !== undefined && <p className="num">≈ {money(round(v), cur)}</p>}<RateNote from={f.currency} to={cur} /></div>}
      <input className="input" aria-label="Concepto" placeholder="Concepto" value={f.title} onChange={(e) => set({ ...f, title: e.target.value })} />
      <div className="chips" role="radiogroup" aria-label="Categoría">{Object.entries(CATS).map(([k, t]) => <button type="button" key={k} role="radio" className="chip" aria-checked={f.category === k} onClick={() => set({ ...f, category: k as ExpenseCategory })}>{t}</button>)}</div>
      <div className="group" style={{ background: "var(--fill)" }}><label><span>Fecha</span><input type="date" required value={f.date} onChange={(e) => set({ ...f, date: e.target.value })} /></label>
        <div><span>Aún sin pagar</span><button type="button" role="switch" className="switch" aria-label="Aún sin pagar" aria-checked={f.planned} onClick={() => set({ ...f, planned: !f.planned })} /></div>
        {trip.people.length > 1 && !f.planned && <label><span>Ha pagado</span><select value={f.paidBy} onChange={(e) => set({ ...f, paidBy: e.target.value })}>{trip.people.map((p) => <option key={p}>{p}</option>)}</select></label>}</div>
      {err && <p className="note bad" role="alert">{err}</p>}
      <button className="btn primary">Guardar</button></form></Modal>
  );
}

function Group({ trip, pays }: { trip: Trip; pays: ReturnType<typeof settle> }) {
  const [person, setPerson] = useState(""), cur = trip.brief.currency;
  return (
    <div className="stack">
      <div className="chips">{trip.people.map((p) => <span key={p} className="chip">{p}{trip.people.length > 1 && <button aria-label={`Quitar a ${p}`} onClick={() => trip.expenses.some((e) => e.paidBy === p) ? toast(`${p} tiene gastos anotados`) : updateTrip(trip.id, (t) => ({ ...t, people: t.people.filter((x) => x !== p) }))}><X size={14} /></button>}</span>)}</div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); const n = person.trim(); if (n && !trip.people.includes(n)) { updateTrip(trip.id, (t) => ({ ...t, people: [...t.people, n] })); setPerson(""); } }}><input className="input" aria-label="Nombre de la persona" placeholder="Nombre" value={person} onChange={(e) => setPerson(e.target.value)} /><button className="btn">Añadir</button></form>
      {trip.people.length > 1 && (pays.length ? <div className="group" style={{ background: "var(--fill)" }}>{pays.map((p) => <div key={p.from + p.to}><span>{p.from} debe a {p.to}</span><b className="num">{money(p.amount, cur)}</b></div>)}</div> : <p className="muted">Estáis en paz.</p>)}
    </div>
  );
}
