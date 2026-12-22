"use client";
import { ArrowUpDown } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { money } from "@/lib/client";
import { convert, CURRENCIES, currencyName, rateDate } from "@/lib/currency";
import { useRates } from "@/lib/fx";
import { fmtDate } from "@/lib/geo";
import { parseAmount } from "@/lib/money";
import { useStore } from "@/lib/store";
import { Modal } from "./ui";

type Ask = { amount: number; from: string; to: string } | null;
let ask: Ask = null;
const subs = new Set<() => void>(), put = (a: Ask) => { ask = a; subs.forEach((f) => f()); };
export const openConverter = (amount = 10, from = "USD", to = "EUR") => put({ amount, from, to });

/** Precio en su moneda original y, al lado, en la de la persona. Al tocarlo se abre el conversor. */
export function Price({ amount, currency, only }: { amount: number; currency: string; only?: boolean }) {
  const mine = useStore().prefs.currency, { data } = useRates(), v = convert(data, amount, currency, mine);
  if (currency === mine) return <span className="price">{money(amount, currency)}</span>;
  return (
    <button type="button" className="price" title="Abrir el conversor" onClick={(e) => { e.stopPropagation(); openConverter(amount, currency, mine); }}>
      {money(amount, currency)}{!only && v !== undefined && <span className="alt"> ≈ {money(Math.round(v * 100) / 100, mine)}</span>}
    </button>
  );
}

export function RateNote({ from, to }: { from: string; to: string }) {
  const { data, old, error } = useRates(), one = convert(data, 1, from, to), d = rateDate(data, from, to);
  if (from === to) return null;
  if (!data) return <p className="tiny muted">{error ? "Sin tipos de cambio ahora mismo." : "Consultando el cambio…"}</p>;
  if (one === undefined || !d) return <p className="tiny muted">No hay un cambio publicado para esta moneda.</p>;
  return <p className={`tiny ${old ? "tag warn" : "muted"}`} style={{ display: "block" }}>1 {from} = {one.toLocaleString("es", { maximumSignificantDigits: 5 })} {to}. {data.provider}, cambio del {fmtDate(d, { day: "numeric", month: "long" })}, consultado a las {new Date(data.fetchedAt).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}. {old ? "Es el último guardado: puede estar desactualizado." : "Tu banco puede aplicar otro."}</p>;
}

export function Converter() {
  const a = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => ask, () => null);
  return a && <Box key={`${a.amount}${a.from}${a.to}`} a={a} />;
}
function Box({ a }: { a: NonNullable<Ask> }) {
  const [text, setText] = useState(String(a.amount).replace(".", ",")), [from, setFrom] = useState(a.from), [to, setTo] = useState(a.to);
  const { data } = useRates(), v = convert(data, parseAmount(text) || 0, from, to);
  const pick = (val: string, set: (s: string) => void, label: string) => <select className="input" style={{ width: 104, fontWeight: 600 }} aria-label={label} suppressHydrationWarning title={currencyName(val)} value={val} onChange={(e) => set(e.target.value)}>{CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>;
  return (
    <Modal title="Conversor" onClose={() => put(null)}>
      <div className="stack">
        <div className="row"><input className="input num" style={{ fontSize: "1.7rem", fontWeight: 600, minHeight: 60 }} autoFocus inputMode="decimal" aria-label="Importe" value={text} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, ""))} />{pick(from, setFrom, "Moneda de origen")}</div>
        <button className="icon-btn" style={{ justifySelf: "center" }} aria-label="Intercambiar monedas" onClick={() => { setFrom(to); setTo(from); }}><ArrowUpDown size={19} /></button>
        <div className="row"><output className="input num" style={{ fontSize: "1.7rem", fontWeight: 600, minHeight: 60, background: "none", paddingLeft: 14 }}>{v === undefined ? "—" : v.toLocaleString("es", { maximumFractionDigits: 2 })}</output>{pick(to, setTo, "Moneda de destino")}</div>
        <RateNote from={from} to={to} />
      </div>
    </Modal>
  );
}
