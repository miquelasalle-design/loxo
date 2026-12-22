import type { Expense } from "./types.ts";

/**
 * Saldos de un grupo en céntimos, para que la suma sea siempre exactamente cero.
 * Positivo: le deben. Negativo: debe.
 */
export function balances(expenses: Expense[], people: string[]) {
  const b = new Map(people.map((p) => [p, 0]));
  for (const e of expenses) {
    if (e.planned || !e.paidBy || !b.has(e.paidBy)) continue;
    const among = (e.split?.length ? e.split : people).filter((p) => b.has(p));
    if (!among.length) continue;
    const cents = Math.round(e.converted * 100), part = Math.trunc(cents / among.length);
    let rest = cents - part * among.length;
    b.set(e.paidBy, b.get(e.paidBy)! + cents);
    for (const p of among) { const x = rest > 0 ? 1 : 0; rest -= x; b.set(p, b.get(p)! - part - x); }
  }
  return b;
}

/** Pagos que saldan el grupo con pocas transferencias. */
export function settle(b: Map<string, number>) {
  const owe = [...b].filter(([, v]) => v < 0).map(([p, v]) => ({ p, v: -v })).sort((x, y) => y.v - x.v);
  const get = [...b].filter(([, v]) => v > 0).map(([p, v]) => ({ p, v })).sort((x, y) => y.v - x.v);
  const out: { from: string; to: string; amount: number }[] = [];
  for (let i = 0, j = 0; i < owe.length && j < get.length;) {
    const n = Math.min(owe[i].v, get[j].v);
    out.push({ from: owe[i].p, to: get[j].p, amount: n / 100 });
    if (!(owe[i].v -= n)) i++;
    if (!(get[j].v -= n)) j++;
  }
  return out;
}

/** Acepta «1.234,50», «1234.5» o «12,5». */
export function parseAmount(s: string) {
  const t = s.replace(/[^\d.,]/g, ""), i = Math.max(t.lastIndexOf(","), t.lastIndexOf("."));
  if (i < 0) return Number(t);
  const dec = t.slice(i + 1);
  // El mismo separador repetido (1.234.567) solo puede ser de millares.
  if (t.indexOf(t[i]) !== i) return Number(t.replace(/[.,]/g, ""));
  // Tres cifras tras un único separador: es de millares.
  return dec.length === 3 && t.indexOf(t[i]) === i && !/[.,]/.test(t.slice(0, i)) ? Number(t.slice(0, i) + dec) : Number(t.slice(0, i).replace(/[.,]/g, "") + "." + dec);
}
