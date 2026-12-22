/**
 * Preguntas que se responden con datos, sin modelo de lenguaje: cambio, rutas, billetes y gasto en transporte.
 * Son reglas estrictas: si la frase no encaja con claridad, no se interpreta y pasa al copiloto.
 */
import { currencyName } from "./currency.ts";
import type { Sort } from "./transport.ts";

export type When = "hoy" | "mañana" | "viaje";
export type Intent =
  | { k: "cambio"; amount: number; from: string; to?: string }
  | { k: "ruta"; to: string; from?: string; sort: Sort; mode?: "pie" | "transporte"; when?: When }
  | { k: "gasto"; when?: When } | { k: "billete" } | { k: "abono" } | { k: "cerca" };

export const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[¿?¡!«»"]/g, " ").replace(/\s+/g, " ").trim();

const WORDS: Record<string, number> = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, doscientos: 200, doscientas: 200, quinientos: 500, quinientas: 500, mil: 1000 };
const MONEY: [RegExp, string][] = [[/^(euros?|€)$/, "EUR"], [/^(libras?( esterlinas?)?|£)$/, "GBP"], [/^(dolar(es)?( estadounidenses?| americanos?)?|\$)$/, "USD"], [/^(yen(es)?|¥)$/, "JPY"], [/^francos?( suizos?)?$/, "CHF"], [/^zlotys?$/, "PLN"], [/^(forintos?|florin(es)? hungaros?)$/, "HUF"], [/^liras?( turcas?)?$/, "TRY"], [/^reales$/, "BRL"], [/^yuan(es)?$/, "CNY"], [/^baht?s?$/, "THB"]];

/** Código ISO de una moneda escrita. «Coronas» o «pesos» a secas solo se entienden si hay una moneda local que encaje. */
export function currencyCode(raw: string, local?: string): string | undefined {
  const s = plain(raw).replace(/^(moneda local|los|las|el|la) /, "");
  const hit = MONEY.find(([re]) => re.test(s))?.[1];
  if (hit) return hit;
  if (/^[a-z]{3}$/.test(s) && currencyName(s.toUpperCase()) !== s.toUpperCase()) return s.toUpperCase();
  const stem = s.replace(/(es|s)$/, "");
  if (local && stem.length > 3 && plain(currencyName(local)).startsWith(stem)) return local;
  for (const c of ["CZK", "SEK", "NOK", "DKK", "ISK", "MXN", "ARS", "COP", "CLP", "UYU", "MAD", "AED", "INR", "KRW", "CAD", "AUD", "NZD"]) {
    const words = plain(currencyName(c)).split(" "), mine = s.split(" ");
    if (mine.length > 1 && words.length === mine.length && words.every((w, i) => mine[i].startsWith(w.slice(0, -1)))) return c;
  }
}
function amountOf(s: string): number | undefined {
  if (s in WORDS) return WORDS[s];
  if (!/^\d[\d.,]*$/.test(s)) return undefined;
  const n = Number(/,\d{1,2}$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : /^\d{1,3}([.,]\d{3})+$/.test(s) ? s.replace(/[.,]/g, "") : s.replace(",", "."));
  return n > 0 && n < 1e9 ? n : undefined;
}

const when = (s: string): When | undefined => (/\bmanana\b/.test(s) ? "mañana" : /\bhoy\b/.test(s) ? "hoy" : /\b(viaje|total|todo)\b/.test(s) ? "viaje" : undefined);
/** Una petición que además pide cambiar algo necesita entender la frase entera. */
const EDIT = /\b(anade|anadelo|quita|mueve|sustituye|organiza|reorganiza|planifica|propon|recomienda)/;

export function parseIntent(text: string, local?: string): Intent | undefined {
  const s = plain(text).replace(/[.;:]+$/, "");
  if (!s || s.length > 160 || EDIT.test(s)) return undefined;

  const m = /^(?:a )?(?:cuantos? (?:son|es|vale|valen|serian|seria)|convierte(?:me)?|pasa(?:me)?|cambia)?\s*([€£$¥])?\s*(\d[\d.,]*|[a-z]+)\s*([€£$¥]|[a-z]+(?: [a-z]+)?)?(?: (?:en|a|son en) (.+))?$/.exec(s);
  if (m) {
    const amount = amountOf(m[2]), from = currencyCode(m[1] ?? m[3] ?? "", local);
    if (amount && from) { const to = m[4] ? currencyCode(m[4], local) : undefined; if (!m[4] || to) return { k: "cambio", amount, from, to }; }
  }

  if (/\b(abonos?|pase|travelcard|navigo|billetes sueltos)\b/.test(s) && /\b(compensa|conviene|mejor|necesito|comprar|merece|sale|cual|que)\b/.test(s)) return { k: "abono" };
  if (/\b(cuanto|gasto|gastare|gastar)\b/.test(s) && /\btransporte\b/.test(s) && !/\b(llegar|ir) (a|al|hasta)\b/.test(s)) return { k: "gasto", when: when(s) };
  if (/^(cuanto (cuesta|vale)|que (cuesta|vale)|precio de)l? (el |un |la )?(billete|metro|bus|autobus|tranvia|transporte)( (de|del|en) [a-z ]+)?$/.test(s)) return { k: "billete" };
  if (/^que (hay|puedo ver|ver|visitar)( interesante)? (por aqui )?(cerca|alrededor)( de aqui| de mi)?$/.test(s)) return { k: "cerca" };

  const r = /^(.*?)\b(?:llegar|llego|llegamos|ir|voy|vamos|va)\b(.*?) (?:a la|a las|a los|al|a|hasta el|hasta la|hasta) (.+)$/.exec(s) ?? /^((?:ruta|rutas|camino|trayecto)\b)(.*?) (?:a la|al|a|hasta el|hasta la|hasta) (.+)$/.exec(s);
  if (r && /\b(como|forma|manera|puedo|puede|ruta|rutas|camino|trayecto|cuanto|quiero|cual|se)\b/.test(r[1] + " ")) {
    const all = r[1] + r[2];
    let to = r[3], from: string | undefined;
    const f = /^(.+?) (?:desde|saliendo de) (?:el |la |los |las )?(.+)$/.exec(to) ?? /\bdesde (?:el |la )?(.+)$/.exec(all);
    if (f?.length === 3) { to = f[1]; from = f[2]; } else if (f) from = f[1];
    const tail = to; to = to.replace(/\b(manana|hoy|ahora|andando|caminando|a pie|en metro|en bus|en autobus|en transporte( publico)?|sin (hacer )?transbordos?|por favor|lo mas (rapido|barato) posible)\b/g, "").replace(/[, ]+$/, "").trim();
    from = from?.replace(/\b(manana|hoy|ahora)\b/g, "").trim() || undefined;
    if (to.length < 2) return undefined;
    const w = all + " " + tail, foot = /\b(andando|caminando|a pie|walk)\b/.test(w);
    return { k: "ruta", to, from, when: when(w), mode: foot ? "pie" : /\b(metro|bus|autobus|tren|tranvia|transporte)\b/.test(w) ? "transporte" : undefined,
      sort: /\b(barat|economic|cuesta)/.test(w) ? "barato" : /\btransbordos?\b/.test(w) ? "transbordos" : /\b(menos a pie|caminar menos|andar menos)\b/.test(w) ? "andar" : /\bcomod/.test(w) ? "comodo" : "rapido" };
  }
}
