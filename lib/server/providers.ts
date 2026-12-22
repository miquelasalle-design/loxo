/**
 * Capa de abstracción de proveedores. El resto de la aplicación solo conoce estas funciones
 * y los tipos de lib/types.ts: cambiar de proveedor significa cambiar este archivo.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import catalog from "../../data/catalog.json" with { type: "json" };
import { CURRENCIES, type Rates } from "../currency.ts";
import { haversine } from "../geo.ts";
import type { Category, City, ClimateMonth, LatLon, Photo, Place } from "../types.ts";
import { getJSON, ProviderError } from "./http.ts";
import { base, meteo, NotLicensed, replaced } from "./sources.ts";

const DAY = 86400;
const qs = (o: Record<string, string | number>) => new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)])).toString();
const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const strip = (h = "") => h.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();

/* ---------- Ciudades: GeoNames vía Open-Meteo ---------- */

interface OMCity { id: number; name: string; latitude: number; longitude: number; country?: string; country_code?: string; timezone?: string; admin1?: string; population?: number; feature_code?: string }
const toCity = (r: OMCity): City => ({ id: r.id, name: r.name, country: r.country ?? "", cc: r.country_code ?? "", lat: r.latitude, lon: r.longitude, tz: r.timezone ?? "UTC", admin: r.admin1 });

/** Sin buscador con licencia quedan las ciudades del catálogo propio. */
const fromCatalog = (d: (typeof catalog.destinations)[number]): City => ({ id: d.id, name: d.name, country: d.country, cc: d.cc, lat: d.lat, lon: d.lon, tz: d.tz });
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export async function searchCities(q: string): Promise<City[]> {
  let url: string;
  try { url = meteo("geocoding-api", `/v1/search?${qs({ name: q, count: 8, language: "es" })}`); } catch (e) { if (e instanceof NotLicensed) return catalog.destinations.filter((d) => plain(d.name).startsWith(plain(q))).slice(0, 8).map(fromCatalog); throw e; }
  const { data } = await getJSON<{ results?: OMCity[] }>(url, { ttl: 30 * DAY });
  return (data.results ?? []).filter((r) => r.feature_code?.startsWith("PPL") || r.feature_code === "ISL" || r.feature_code?.startsWith("ADM")).map(toCity);
}
export async function getCity(id: number): Promise<City> {
  let url: string;
  try { url = meteo("geocoding-api", `/v1/get?${qs({ id, language: "es" })}`); } catch (e) { const d = catalog.destinations.find((x) => x.id === id); if (e instanceof NotLicensed && d) return fromCatalog(d); throw e; }
  const { data } = await getJSON<OMCity>(url, { ttl: 90 * DAY });
  return toCity(data);
}

/* ---------- Direcciones y establecimientos: Photon (OpenStreetMap) ---------- */

interface Feature { properties: Record<string, string>; geometry: { coordinates: [number, number] } }

const OSM_CAT: Record<string, Category> = {
  restaurant: "restaurante", fast_food: "restaurante", food_court: "restaurante", cafe: "cafe", ice_cream: "cafe", bar: "bar", pub: "bar", biergarten: "bar",
  bakery: "panaderia", pastry: "panaderia", hotel: "hotel", hostel: "hotel", guest_house: "hotel", apartment: "hotel", motel: "hotel", resort: "hotel",
  museum: "museo", gallery: "museo", viewpoint: "mirador", park: "parque", garden: "parque", marketplace: "mercado", theatre: "teatro",
  place_of_worship: "templo", castle: "palacio", palace: "palacio", monument: "monumento", memorial: "monumento", beach: "playa", bridge: "puente", square: "plaza",
  neighbourhood: "barrio", suburb: "barrio", quarter: "barrio", station: "transporte", aerodrome: "transporte", subway_entrance: "transporte", tram_stop: "transporte",
  books: "tienda", mall: "tienda", department_store: "tienda", clothes: "tienda", gift: "tienda", attraction: "monumento", theme_park: "ocio", zoo: "ocio", aquarium: "ocio",
};
const address = (p: Record<string, string>) => [[p.street, p.housenumber].filter(Boolean).join(" "), p.district, p.city].filter(Boolean).slice(0, 3).join(", ") || undefined;

function fromPhoton(f: Feature, at: string): Place | null {
  const p = f.properties;
  if (!p.name) return null;
  return {
    id: `osm:${p.osm_type}${p.osm_id}`, name: p.name, category: OSM_CAT[p.osm_value] ?? "otro",
    lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], address: address(p) ?? [p.state, p.country].filter(Boolean).join(", "),
    source: { provider: "OpenStreetMap (Photon)", status: "verificado", fetchedAt: at, ref: `https://www.openstreetmap.org/${{ N: "node", W: "way", R: "relation" }[p.osm_type]}/${p.osm_id}` },
  };
}

export async function searchPlaces(q: string, near?: LatLon): Promise<Place[]> {
  const { data, fetchedAt } = await getJSON<{ features: Feature[] }>(
    `${base("geocoder")}/api/?${qs({ q, limit: 10, ...(near ? { lat: near.lat.toFixed(2), lon: near.lon.toFixed(2), zoom: 12 } : {}) })}`, { ttl: 7 * DAY });
  return data.features.map((f) => fromPhoton(f, fetchedAt)).filter((p): p is Place => !!p);
}

export const POI_TAGS = {
  restaurante: ["amenity:restaurant"], cafe: ["amenity:cafe"], bar: ["amenity:bar", "amenity:pub"], panaderia: ["shop:bakery", "shop:pastry"],
  mercado: ["amenity:marketplace"], hotel: ["tourism:hotel", "tourism:hostel", "tourism:guest_house"], museo: ["tourism:museum", "tourism:gallery"],
  mirador: ["tourism:viewpoint"], parque: ["leisure:park", "leisure:garden"], tienda: ["shop:books", "shop:gift", "shop:department_store"],
  transporte: ["railway:station", "railway:subway_entrance", "railway:tram_stop"],
} as const;
export type PoiKind = keyof typeof POI_TAGS;

export async function pois(kind: PoiKind, at: LatLon, radiusM = 1500): Promise<Place[]> {
  // Se redondea el centro a ~100 m para reutilizar la caché.
  const c = { lat: +at.lat.toFixed(3), lon: +at.lon.toFixed(3) };
  // Overpass da horarios y cocina, pero se satura: si tarda más de 3 s responde Photon, y lo de Overpass queda en caché para la próxima.
  const rich = overpassPois(kind, c, radiusM).catch(() => null);
  const quick = await Promise.race([rich, new Promise<null>((s) => setTimeout(() => s(null), 3000))]);
  return quick ?? photonPois(kind, c, radiusM).catch(async (e) => { const late = await rich; if (late) return late; throw e; });
}

const photonPois = (kind: PoiKind, c: LatLon, radiusM: number) => photonNear(POI_TAGS[kind], c, radiusM);
async function photonNear(osmTags: readonly string[], c: LatLon, radiusM: number) {
  const tags = osmTags.map((t) => `osm_tag=${t}`).join("&");
  const { data, fetchedAt } = await getJSON<{ features: Feature[] }>(
    `${base("geocoder")}/reverse?${qs({ lat: +c.lat.toFixed(3), lon: +c.lon.toFixed(3), radius: Math.max(0.2, radiusM / 1000), limit: 50 })}&${tags}`, { ttl: 3 * DAY });
  return data.features.map((f) => fromPhoton(f, fetchedAt)).filter((p): p is Place => !!p && haversine(p, c) <= radiusM * 1.05);
}

/* ---------- Overpass: horarios, cocina y web. Opcional: suele saturarse ---------- */

interface OElement { type: string; id: number; lat?: number; lon?: number; center?: LatLon; tags?: Record<string, string> }
const overpass = async (query: string, ttl: number) => {
  const url = base("overpass"), first = overpassAt(url, query, ttl);
  return replaced("overpass") ? first : first.catch(() => overpassAt("https://overpass.kumi.systems/api/interpreter", query, ttl));
};
async function overpassAt(url: string, query: string, ttl: number) {
  return getJSON<{ elements: OElement[]; remark?: string }>(url, {
    ttl, timeout: 9000, tries: 1, body: "data=" + encodeURIComponent(`[out:json][timeout:8];${query}`),
    valid: (d) => Array.isArray((d as { elements?: unknown }).elements) && !/error|timed out/i.test((d as { remark?: string }).remark ?? ""),
  });
}
async function overpassPois(kind: PoiKind, c: LatLon, r: number): Promise<Place[]> {
  const q = POI_TAGS[kind].map((t) => { const [k, v] = t.split(":"); return `nwr[${k}=${v}][name](around:${r},${c.lat},${c.lon});`; }).join("");
  const { data, fetchedAt } = await overpass(`(${q});out center 200;`, 3 * DAY);
  return data.elements.flatMap((e): Place[] => {
    const t = e.tags ?? {}, p = e.center ?? (e as LatLon);
    if (p.lat == null) return [];
    return [{
      id: `osm:${e.type[0].toUpperCase()}${e.id}`, name: t["name:es"] ?? t.name, category: kind, lat: p.lat, lon: p.lon,
      address: [[t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" "), t["addr:city"]].filter(Boolean).join(", ") || undefined,
      hours: t.opening_hours, cuisine: t.cuisine?.replace(/_/g, " ").replace(/;/g, ", "), website: safeUrl(t.website ?? t["contact:website"]),
      source: { provider: "OpenStreetMap", status: "verificado", fetchedAt, ref: `https://www.openstreetmap.org/${e.type}/${e.id}` },
    }];
  }).sort((a, b) => haversine(a, c) - haversine(b, c));
}
export const safeUrl = (u?: string) => (u && /^https?:\/\//i.test(u) ? u : undefined);

/** Añade horarios a lugares de Wikidata cuando OSM los documenta. Si falla, quedan sin verificar. */
export async function withHours(places: Place[]): Promise<Place[]> {
  const ids = places.filter((p) => p.id.startsWith("wd:") && !p.hours).map((p) => p.id.slice(3));
  if (!ids.length) return places;
  try {
    const lat = places.map((p) => p.lat), lon = places.map((p) => p.lon);
    const box = [Math.min(...lat) - 0.01, Math.min(...lon) - 0.01, Math.max(...lat) + 0.01, Math.max(...lon) + 0.01].map((x) => x.toFixed(3)).join(",");
    const { data } = await overpass(`nwr[wikidata~"^(${ids.sort().join("|")})$"][opening_hours](${box});out tags;`, 3 * DAY);
    const by = new Map(data.elements.map((e) => ["wd:" + e.tags!.wikidata, e.tags!]));
    return places.map((p) => (by.has(p.id) ? { ...p, hours: by.get(p.id)!.opening_hours, website: p.website ?? safeUrl(by.get(p.id)!.website) } : p));
  } catch { return places; }
}

/* ---------- Lugares de interés: Wikipedia + Wikidata + Commons ---------- */

interface Entity {
  id: string; labels?: Record<string, { value: string }>; descriptions?: Record<string, { value: string }>;
  sitelinks?: Record<string, { title: string }>;
  claims?: Record<string, { rank: string; mainsnak: { datavalue?: { value: unknown } }; qualifiers?: Record<string, unknown> }[]>;
}
const LANGS = "es|en|mul";
const label = (e?: Entity) => e?.labels?.es?.value ?? e?.labels?.mul?.value ?? e?.labels?.en?.value;
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
const claimIds = (e: Entity, p: string) => {
  const all = (e.claims?.[p] ?? []).filter((c) => c.rank !== "deprecated" && !c.qualifiers?.P582);
  const best = all.filter((c) => c.rank === "preferred");
  return (best.length ? best : all).map((c) => (c.mainsnak.datavalue?.value as { id?: string })?.id).filter((x): x is string => !!x);
};
const claimValue = <T,>(e: Entity, p: string) => e.claims?.[p]?.find((c) => c.rank !== "deprecated")?.mainsnak.datavalue?.value as T | undefined;

async function entities(ids: string[], props: string, ttl = 30 * DAY): Promise<Map<string, Entity>> {
  const out = new Map<string, Entity>();
  for (const part of chunk([...new Set(ids)].sort(), 50)) {
    const { data } = await getJSON<{ entities: Record<string, Entity> }>(
      `https://www.wikidata.org/w/api.php?${qs({ action: "wbgetentities", ids: part.join("|"), props, languages: LANGS, format: "json" })}`, { ttl, timeout: 20000, tries: 3 });
    Object.values(data.entities ?? {}).forEach((e) => out.set(e.id, e));
  }
  return out;
}

/** Etiqueta inglesa del tipo de Wikidata → categoría. El orden importa. */
const TYPE_RULES: [RegExp, Category | null][] = [
  [/stock exchange|stock market|financial|embassy|university|school|hospital|company|enterprise|organi[sz]ation|football|stadium|arena|airport|government agency|ministry|newspaper|station|metro|subway|railway|hotel|prison|administrative|municipality|capital|battle|event|festival|constituency|street|avenue|road|office building|headquarters|human|language|former|destroyed|parliament|diocese|institute|academy|broadcaster|bank|cemetery district/i, null],
  [/museum|gallery|exhibition|planetarium/i, "museo"],
  [/palace|castle|fort|ch[âa]teau|citadel|alc[áa]zar|villa|manor/i, "palacio"],
  [/cathedral|church|basilica|mosque|temple|synagogue|monastery|abbey|convent(?!ion)|chapel|shrine|pagoda|\bwat\b|minster|stupa/i, "templo"],
  [/viewpoint|observation|scenic/i, "mirador"],
  [/botanical|garden|park|urban green/i, "parque"],
  [/zoo|aquarium|amusement|theme park|oceanarium|ferris/i, "ocio"],
  [/square|plaza/i, "plaza"],
  [/(?<!regulated |stock |financial |capital )market|bazaar|souq|souk/i, "mercado"],
  [/beach/i, "playa"],
  [/bridge|aqueduct|viaduct/i, "puente"],
  [/amphitheat|(roman|greek|ancient).*theat/i, "monumento"],
  [/theat|opera|concert hall|auditorium|convention cent|cultural cent|arts cent/i, "teatro"],
  [/neighbou?rhood|quarter|old town|historic (district|cent)|city district|chinatown|bairro|barrio/i, "barrio"],
  [/lake|waterfall|mountain|hill|nature reserve|national park|canyon|volcano|glacier|island|bay|cape|cliff/i, "naturaleza"],
  [/tower|monument|memorial|statue|arch|ruins|archaeolog|landmark|skyscraper|fountain|city gate|lighthouse|elevator|funicular|tourist attraction|cultural heritage|mausoleum|tomb|necropolis|cemetery|town hall|city wall|sculpture|amphitheat|observatory|thermae|triumphal|obelisk|historic site/i, "monumento"],
];
const classify = (types: string[]): Category | undefined => {
  const cats = types.map((t) => TYPE_RULES.find(([r]) => r.test(t))?.[1]);
  // Basta un tipo excluyente si nada lo identifica claramente como visitable.
  return cats.find((c): c is Category => !!c && c !== "monumento") ?? (cats.includes(null) ? undefined : cats.find((c): c is Category => !!c));
};

export async function commonsPhotos(files: string[], width = 960): Promise<Map<string, Photo>> {
  const out = new Map<string, Photo>();
  for (const part of chunk(files, 50)) {
    try {
      const { data } = await getJSON<{ query: { pages: Record<string, { title: string; imageinfo?: { thumburl: string; descriptionurl: string; extmetadata?: Record<string, { value: string }> }[] }>; normalized?: { from: string; to: string }[] } }>(
        `https://commons.wikimedia.org/w/api.php?${qs({ action: "query", format: "json", prop: "imageinfo", iiprop: "url|extmetadata", iiextmetadatafilter: "Artist|LicenseShortName", iiurlwidth: width, titles: part.map((f) => "File:" + f).join("|") })}`,
        { ttl: 60 * DAY, timeout: 20000, tries: 3 });
      for (const p of Object.values(data.query.pages)) {
        const i = p.imageinfo?.[0];
        if (i) out.set(p.title.replace(/^File:/, ""), { url: i.thumburl.split("?")[0], page: i.descriptionurl, author: strip(i.extmetadata?.Artist?.value).replace(/ ?\[\d+\]/g, "").slice(0, 60) || undefined, license: strip(i.extmetadata?.LicenseShortName?.value) || undefined });
      }
    } catch { /* sin foto antes que una foto equivocada */ }
  }
  return out;
}

/** Descarta lo que Wikidata sitúa cerca pero no es una visita: universidades, viviendas, oficinas y entidades administrativas. */
const visitable = (p: Pick<Place, "name" | "description" | "category" | "fame">) =>
  !/^(universidad|universit|university of|colegio)|^\S+( \S+)? university$|university estate|private residences/i.test(p.name)
  && !/^(universidad|barrio especial|municipio|localidad|aldea|pueblo de|rascacielos residencial)/i.test(p.description ?? "")
  && !(p.category === "monumento" && (/building$|facility$|world trade center/i.test(p.name) || /^(rascacielos|edificio en) /i.test(p.description ?? "")) && (p.fame ?? 0) < 60);

/** Instantánea fechada para los destinos del catálogo (scripts/build-sights.mjs): lo esencial no depende del cupo de Wikimedia. */
async function snapshot(at: LatLon): Promise<Place[] | null> {
  const hit = catalog.destinations.find((d) => haversine(d, at) < 4000);
  if (!hit) return null;
  const raw = await readFile(path.join(process.cwd(), "data", "sights", `${hit.id}.json`), "utf8").catch(() => null);
  return raw ? (JSON.parse(raw) as Place[]).filter(visitable) : null;
}

/**
 * Lugares de interés por notoriedad. Si Wikimedia no responde: museos, castillos, miradores y parques
 * de OpenStreetMap, sin notoriedad ni foto (`fame` indefinido). Quien los use debe avisarlo.
 */
export async function sights(at: LatLon, radiusKm = 7): Promise<Place[]> {
  const known = radiusKm === 7 ? await snapshot(at) : null;
  if (known) return known;
  try { return await wikiSights(at, radiusKm); } catch (e) {
    const tags = [["tourism:museum"], ["historic:castle", "historic:monument"], ["tourism:viewpoint"], ["leisure:park"]];
    const got = await Promise.all(tags.map((t) => photonNear(t, at, Math.min(radiusKm, 4) * 1000).catch(() => [])));
    const seen = new Set<string>(), out = got.flat().filter((p) => p.category !== "otro" && !seen.has(p.name) && seen.add(p.name));
    if (!out.length) throw e;
    return out;
  }
}

export async function wikiSights(at: LatLon, radiusKm: number): Promise<Place[]> {
  const c = { lat: at.lat.toFixed(3), lon: at.lon.toFixed(3) };
  const found = await getJSON<{ query?: { pages: Record<string, { pageprops?: { wikibase_item?: string } }> } }>(
    `https://en.wikipedia.org/w/api.php?${qs({ action: "query", format: "json", generator: "search", gsrsearch: `nearcoord:${radiusKm}km,${c.lat},${c.lon}`, gsrsort: "incoming_links_desc", gsrlimit: 200, gsrnamespace: 0, prop: "pageprops", ppprop: "wikibase_item" })}`,
    { ttl: 30 * DAY, tries: 3 });
  const ids = Object.values(found.data.query?.pages ?? {}).map((p) => p.pageprops?.wikibase_item).filter((x): x is string => !!x);
  if (!ids.length) return [];
  const ents = [...(await entities(ids, "claims|labels|descriptions|sitelinks")).values()].filter((e) => !e.claims?.P576 && !e.claims?.P582 && e.claims?.P625);
  const types = await entities(ents.flatMap((e) => claimIds(e, "P31")), "labels", 180 * DAY);
  const list = ents.flatMap((e) => {
    const cat = classify(claimIds(e, "P31").map((t) => types.get(t)?.labels?.en?.value ?? ""));
    const pos = claimValue<{ latitude: number; longitude: number }>(e, "P625"), name = label(e);
    if (!cat || !pos || !name || haversine(at, { lat: pos.latitude, lon: pos.longitude }) > radiusKm * 1200) return [];
    const wikis = Object.keys(e.sitelinks ?? {}).filter((k) => /^[a-z_]+wiki$/.test(k) && k !== "commonswiki");
    return [{ e, cat, pos, name, fame: wikis.length }];
  }).filter((x) => x.fame >= 3).sort((a, b) => b.fame - a.fame).slice(0, 100);
  const photos = await commonsPhotos(list.map((x) => claimValue<string>(x.e, "P18")).filter((x): x is string => !!x));
  return list.map(({ e, cat, pos, name, fame }): Place => {
    const w = e.sitelinks?.eswiki ? ["es", e.sitelinks.eswiki.title] : e.sitelinks?.enwiki ? ["en", e.sitelinks.enwiki.title] : null;
    return {
      id: `wd:${e.id}`, name: capital(name), category: cat, lat: pos.latitude, lon: pos.longitude, fame,
      description: e.descriptions?.es?.value, photo: photos.get(claimValue<string>(e, "P18") ?? ""),
      wiki: w ? `https://${w[0]}.wikipedia.org/wiki/${encodeURIComponent(w[1].replace(/ /g, "_"))}` : undefined,
      website: safeUrl(claimValue<string>(e, "P856")),
      source: { provider: "Wikidata", status: "verificado", fetchedAt: found.fetchedAt, ref: `https://www.wikidata.org/wiki/${e.id}` },
    };
  }).filter(visitable);
}

/* ---------- Fichas de ciudad y país ---------- */

export interface Summary { text: string; url: string; source: string }
export async function summary(wikiUrl: string): Promise<Summary | null> {
  const m = /^https:\/\/([a-z]{2,3})\.(wikipedia|wikivoyage)\.org\/wiki\/([^?#]+)$/.exec(wikiUrl);
  if (!m) return null;
  const { data } = await getJSON<{ extract?: string }>(`https://${m[1]}.${m[2]}.org/api/rest_v1/page/summary/${m[3]}`, { ttl: 30 * DAY });
  return data.extract ? { text: data.extract, url: wikiUrl, source: m[2] === "wikipedia" ? "Wikipedia" : "Wikivoyage" } : null;
}

async function entityBy(prop: string, value: string | number) {
  const { data } = await getJSON<{ query?: { search: { title: string }[] } }>(
    `https://www.wikidata.org/w/api.php?${qs({ action: "query", list: "search", srsearch: `haswbstatement:${prop}=${value}`, format: "json", srlimit: 1 })}`, { ttl: 90 * DAY, tries: 3 });
  return data.query?.search[0]?.title;
}

export async function cityInfo(city: City) {
  const q = await entityBy("P1566", city.id);
  const e = q ? (await entities([q], "labels|sitelinks|claims")).get(q) : undefined;
  const link = (w: string, l: string, s: string) => (e?.sitelinks?.[w] ? `https://${l}.${s}.org/wiki/${encodeURIComponent(e.sitelinks[w].title.replace(/ /g, "_"))}` : undefined);
  const wiki = link("eswiki", "es", "wikipedia") ?? link("enwiki", "en", "wikipedia");
  const file = e && claimValue<string>(e, "P18");
  const [text, photos] = await Promise.all([wiki ? summary(wiki).catch(() => null) : null, file ? commonsPhotos([file], 1920) : null]);
  return { summary: text, photo: photos?.get(file!), guide: link("eswikivoyage", "es", "wikivoyage") ?? link("enwikivoyage", "en", "wikivoyage"), website: e && safeUrl(claimValue<string>(e, "P856")) };
}

/** Festivos nacionales: OpenHolidays (ODbL, uso comercial permitido) y, donde no llega, Nager.Date. */
async function publicHolidays(cc: string, year: number): Promise<{ date: string; name: string }[]> {
  const open = await getJSON<{ startDate: string; type: string; nationwide: boolean; name: { language: string; text: string }[] }[]>(
    `https://openholidaysapi.org/PublicHolidays?${qs({ countryIsoCode: cc, validFrom: `${year}-01-01`, validTo: `${year + 1}-12-31` })}`, { ttl: 30 * DAY, valid: Array.isArray }).then((r) => r.data).catch(() => []);
  const own = open.filter((h) => h.nationwide && h.type === "Public" && h.name.length).map((h) => ({ date: h.startDate, name: (h.name.find((n) => n.language === "ES") ?? h.name.find((n) => n.language !== "EN") ?? h.name[0]).text }));
  if (own.length) return own.sort((a, b) => a.date.localeCompare(b.date));
  try {
    const root = base("holidays");
    const years = await Promise.all([year, year + 1].map((y) => getJSON<{ date: string; name: string; nationalHoliday: boolean; holidayTypes: string[] }[]>(`${root}/api/v4/Holidays/${cc}/${y}`, { ttl: 30 * DAY, valid: Array.isArray }).then((r) => r.data).catch(() => [])));
    return years.flat().filter((h) => h.nationalHoliday && h.holidayTypes.includes("Public")).map((h) => ({ date: h.date, name: h.name }));
  } catch { return []; }
}

export async function countryInfo(cc: string) {
  const q = await entityBy("P297", cc);
  if (!q) throw new ProviderError("Wikidata", "país no encontrado");
  const e = (await entities([q], "labels|claims")).get(q)!;
  const want = { currency: "P38", languages: "P37", plugs: "P2853", emergency: "P2852", side: "P1622" } as const;
  const ids = Object.fromEntries(Object.entries(want).map(([k, p]) => [k, claimIds(e, p)])) as Record<keyof typeof want, string[]>;
  const names = await entities(Object.values(ids).flat(), "labels|claims", 90 * DAY);
  const text = (k: keyof typeof want) => ids[k].map((i) => label(names.get(i))).filter((x): x is string => !!x).slice(0, 5);
  const code = ids.currency.map((i) => claimValue<string>(names.get(i)!, "P498")).find(Boolean);
  const year = new Date().getFullYear();
  const holidays = await publicHolidays(cc, year);
  return {
    name: label(e) ?? cc, currency: text("currency")[0], currencyCode: code, languages: text("languages"), plugs: text("plugs"),
    emergency: text("emergency"), side: text("side")[0], calling: claimValue<string>(e, "P474"), holidays, source: `https://www.wikidata.org/wiki/${q}`,
  };
}
export type CountryInfo = Awaited<ReturnType<typeof countryInfo>>;
export type CityInfo = Awaited<ReturnType<typeof cityInfo>>;

/* ---------- Tiempo y clima: Open-Meteo ---------- */

export interface Forecast {
  fetchedAt: string; tz: string;
  now: { temp: number; code: number; wind: number };
  days: { date: string; code: number; hi: number; lo: number; rain: number; wind: number; sunrise: string; sunset: string }[];
}
export async function forecast(at: LatLon): Promise<Forecast> {
  const { data: d, fetchedAt } = await getJSON<{ timezone: string; current: Record<string, number>; daily: Record<"time" | "sunrise" | "sunset", string[]> & Record<"weather_code" | "temperature_2m_max" | "temperature_2m_min" | "precipitation_probability_max" | "wind_speed_10m_max", number[]> }>(
    meteo("api", `/v1/forecast?${qs({ latitude: at.lat.toFixed(2), longitude: at.lon.toFixed(2), timezone: "auto", forecast_days: 16, current: "temperature_2m,weather_code,wind_speed_10m", daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset" })}`), { ttl: 1800 });
  const x = d.daily;
  return {
    fetchedAt, tz: d.timezone, now: { temp: d.current.temperature_2m, code: d.current.weather_code, wind: d.current.wind_speed_10m },
    days: x.time.map((date, i) => ({ date, code: x.weather_code[i], hi: Math.round(x.temperature_2m_max[i]), lo: Math.round(x.temperature_2m_min[i]), rain: x.precipitation_probability_max[i], wind: Math.round(x.wind_speed_10m_max[i]), sunrise: x.sunrise[i].slice(11), sunset: x.sunset[i].slice(11) })),
  };
}

export async function climate(at: LatLon): Promise<{ months: ClimateMonth[]; source: string }> {
  const y1 = new Date().getFullYear() - 1, y0 = y1 - 2;
  const { data } = await getJSON<{ daily: { time: string[]; temperature_2m_max: (number | null)[]; temperature_2m_min: number[]; precipitation_sum: number[] } }>(
    meteo("archive-api", `/v1/archive?${qs({ latitude: at.lat.toFixed(1), longitude: at.lon.toFixed(1), start_date: `${y0}-01-01`, end_date: `${y1}-12-31`, daily: "temperature_2m_max,temperature_2m_min,precipitation_sum", timezone: "UTC" })}`), { ttl: 180 * DAY, timeout: 20000 });
  const acc = Array.from({ length: 12 }, () => ({ hi: 0, lo: 0, wet: 0, n: 0 }));
  data.daily.time.forEach((t, i) => {
    const a = acc[+t.slice(5, 7) - 1], hi = data.daily.temperature_2m_max[i];
    if (hi == null) return;
    a.hi += hi; a.lo += data.daily.temperature_2m_min[i]; a.wet += data.daily.precipitation_sum[i] >= 1 ? 1 : 0; a.n++;
  });
  return { months: acc.map((a) => ({ hi: Math.round(a.hi / a.n), lo: Math.round(a.lo / a.n), wet: Math.round(a.wet / 3) })), source: `Media ${y0}–${y1} de reanálisis ERA5 (Open-Meteo)` };
}

/* ---------- Rutas: OSRM de FOSSGIS ---------- */

export type Mode = "foot" | "bike" | "car";
const coords = (p: LatLon[]) => p.map((x) => `${x.lon.toFixed(5)},${x.lat.toFixed(5)}`).join(";");

export interface Route { meters: number; minutes: number; line: [number, number][]; legs: { meters: number; minutes: number }[]; provider: string }
export async function route(mode: Mode, points: LatLon[]): Promise<Route> {
  const { data } = await getJSON<{ routes: { distance: number; duration: number; geometry: { coordinates: [number, number][] }; legs: { distance: number; duration: number }[] }[] }>(
    `${base("routing").replace("{mode}", mode)}/route/v1/driving/${coords(points)}?overview=full&geometries=geojson`, { ttl: 30 * DAY, valid: (d) => (d as { code: string }).code === "Ok" });
  const r = data.routes[0];
  return { meters: r.distance, minutes: r.duration / 60, line: r.geometry.coordinates, legs: r.legs.map((l) => ({ meters: l.distance, minutes: l.duration / 60 })), provider: "OSRM · OpenStreetMap" };
}

/** Matriz a pie entre puntos: [metros, minutos][][]. */
export async function walkTable(points: LatLon[]) {
  const { data } = await getJSON<{ distances: number[][]; durations: number[][] }>(
    `${base("routing").replace("{mode}", "foot")}/table/v1/driving/${coords(points)}?annotations=duration,distance`, { ttl: 30 * DAY, valid: (d) => (d as { code: string }).code === "Ok" });
  return data;
}

/* ---------- Cambio de divisa: Frankfurter v2 (bancos centrales) ---------- */

/** Tabla completa con base euro: cualquier par se obtiene cruzando dos monedas. */
export async function rates(): Promise<Rates> {
  const { data, fetchedAt } = await getJSON<{ date: string; quote: string; rate: number }[]>("https://api.frankfurter.dev/v2/rates?base=EUR", { ttl: DAY / 4, valid: (d) => Array.isArray(d) && d.length > 30 });
  const out: Rates = { rates: { EUR: 1 }, dates: {}, provider: "Bancos centrales, vía Frankfurter", fetchedAt };
  for (const r of data) if (CURRENCIES.includes(r.quote)) { out.rates[r.quote] = r.rate; out.dates[r.quote] = r.date; }
  return out;
}

/* ---------- Aeropuertos cercanos: OpenStreetMap ---------- */

export async function airports(at: LatLon): Promise<Place[]> {
  const { data, fetchedAt } = await getJSON<{ features: Feature[] }>(
    `${base("geocoder")}/api/?${qs({ q: "airport", lat: at.lat.toFixed(2), lon: at.lon.toFixed(2), zoom: 9, limit: 30 })}&osm_tag=aeroway:aerodrome`, { ttl: 90 * DAY });
  return data.features.map((f) => fromPhoton(f, fetchedAt)).filter((p): p is Place => !!p && haversine(p, at) < 70000 && /a[eé]ro|airport|lufthavn|flughafen|havalimanı|空港/i.test(p.name) && !/heli|club|field|military|a[eé]r[oó]dromo/i.test(p.name))
    .sort((a, b) => haversine(a, at) - haversine(b, at)).slice(0, 4);
}

/* ---------- Escaparate: lo más notorio de todos los destinos ---------- */

export interface Highlight { place: Place; city: string; cityId: number }
const GROUPS: Record<string, Category[]> = { barrio: ["barrio"], experiencias: ["ocio", "teatro", "playa", "naturaleza", "mirador"], comer: ["mercado"] };
export async function highlights(cat?: string): Promise<Highlight[]> {
  const only = cat ? GROUPS[cat] ?? [] : undefined;
  const all = await Promise.all(catalog.destinations.map(async (d) => ((await snapshot(d)) ?? []).filter((p) => p.photo && (!only || only.includes(p.category))).slice(0, 4).map((place) => ({ place, city: d.name, cityId: d.id }))));
  // Uno por ciudad y vuelta: ningún destino acapara la portada.
  const out: Highlight[] = [];
  for (let i = 0; i < 4; i++) out.push(...all.flatMap((l) => (l[i] ? [l[i]] : [])).sort((a, b) => (b.place.fame ?? 0) - (a.place.fame ?? 0)));
  return out.slice(0, 48);
}
