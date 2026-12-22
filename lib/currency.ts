/** Moneda oficial por país (ISO 3166 → ISO 4217) y conversión. Sin red: se puede probar. */
const BY: Record<string, string> = {
  EUR: "AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC ME MT NL PT SI SK SM VA XK GP MQ GF RE YT BL MF PM", USD: "US EC SV PR PA GU VI AS MP TC VG BQ FM MH PW TL ZW",
  GBP: "GB IM JE GG", CHF: "CH LI", AUD: "AU KI NR TV", NZD: "NZ CK NU TK", DKK: "DK FO GL", NOK: "NO SJ", XOF: "BJ BF CI GW ML NE SN TG", XAF: "CM CF TD CG GQ GA", XCD: "AG DM GD KN LC VC AI MS", XPF: "PF NC WF", ILS: "IL PS", MAD: "MA EH",
  SEK: "SE", ISK: "IS", CZK: "CZ", PLN: "PL", HUF: "HU", RON: "RO", RSD: "RS", ALL: "AL", MKD: "MK", BAM: "BA", MDL: "MD", UAH: "UA", BYN: "BY", RUB: "RU", TRY: "TR", GEL: "GE", AMD: "AM", AZN: "AZ", KZT: "KZ", UZS: "UZ", KGS: "KG", TJS: "TJ", TMT: "TM",
  JPY: "JP", CNY: "CN", HKD: "HK", MOP: "MO", TWD: "TW", KRW: "KR", MNT: "MN", THB: "TH", VND: "VN", LAK: "LA", KHR: "KH", MMK: "MM", MYR: "MY", SGD: "SG", IDR: "ID", PHP: "PH", BND: "BN", INR: "IN", LKR: "LK", NPR: "NP", BTN: "BT", BDT: "BD", PKR: "PK", MVR: "MV", AFN: "AF", IRR: "IR", IQD: "IQ",
  AED: "AE", SAR: "SA", QAR: "QA", KWD: "KW", BHD: "BH", OMR: "OM", YER: "YE", JOD: "JO", LBP: "LB", SYP: "SY", EGP: "EG", TND: "TN", DZD: "DZ", LYD: "LY", ZAR: "ZA", NAD: "NA", BWP: "BW", LSL: "LS", SZL: "SZ", MZN: "MZ", ZMW: "ZM", MWK: "MW", TZS: "TZ", KES: "KE", UGX: "UG", RWF: "RW", BIF: "BI", ETB: "ET", ERN: "ER", DJF: "DJ", SOS: "SO", SDG: "SD", SSP: "SS", NGN: "NG", GHS: "GH", GMD: "GM", GNF: "GN", SLE: "SL", LRD: "LR", CVE: "CV", STN: "ST", AOA: "AO", CDF: "CD", MGA: "MG", MUR: "MU", SCR: "SC", KMF: "KM", MRU: "MR",
  CAD: "CA", MXN: "MX", GTQ: "GT", HNL: "HN", NIO: "NI", CRC: "CR", BZD: "BZ", CUP: "CU", DOP: "DO", HTG: "HT", JMD: "JM", BSD: "BS", BBD: "BB", TTD: "TT", KYD: "KY", BMD: "BM", AWG: "AW", COP: "CO", VES: "VE", PEN: "PE", BOB: "BO", CLP: "CL", ARS: "AR", UYU: "UY", PYG: "PY", BRL: "BR", GYD: "GY", SRD: "SR", FKP: "FK",
  PGK: "PG", FJD: "FJ", SBD: "SB", VUV: "VU", WST: "WS", TOP: "TO",
};
const CC = new Map(Object.entries(BY).flatMap(([cur, l]) => l.split(" ").map((c) => [c, cur] as const)));
export const currencyOf = (cc?: string) => (cc ? CC.get(cc.toUpperCase()) : undefined);
export const CURRENCIES = Object.keys(BY).sort();
export const currencyName = (c: string) => { try { const n = new Intl.DisplayNames("es", { type: "currency" }).of(c); return n && n !== c ? n[0].toUpperCase() + n.slice(1) : c; } catch { return c; } };

/** Tabla con base euro. `dates`: fecha de publicación de cada moneda. */
export interface Rates { rates: Record<string, number>; dates: Record<string, string>; provider: string; fetchedAt: string }
export function convert(r: Rates | undefined, amount: number, from: string, to: string): number | undefined {
  if (from === to) return amount;
  const a = r?.rates[from], b = r?.rates[to];
  return a && b ? (amount / a) * b : undefined;
}
/** Fecha más antigua de las dos: el cambio no es más reciente que su dato más viejo. */
export const rateDate = (r: Rates | undefined, a: string, b: string) => [r?.dates[a], r?.dates[b]].filter((x): x is string => !!x).sort()[0];
