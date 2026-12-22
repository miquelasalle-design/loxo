// Genera data/catalog.json: destinos editoriales + foto acreditada (Wikimedia Commons)
// + climatología mensual (reanálisis ERA5 vía Open-Meteo, 2023-2025).
// Uso: node scripts/build-catalog.mjs
import { mkdir, writeFile, readFile } from "node:fs/promises";

const UA = { "User-Agent": "LoxoTravelApp/0.1 (catalog build script)" };
// Nombres que el geocodificador no da en español habitual.
const NAMES = {}, COUNTRIES = { Holanda: "Países Bajos" };
// Lo que muestra la foto, en español, para el texto alternativo.
const SUBJECTS = {
  "Dom Luís I Bridge": "Puente Don Luis I", "Plaza de España, Seville": "Plaza de España", "San Sebastián": "Ayuntamiento", "Pont Alexandre III": "Puente Alejandro III", "Lake Annecy": "Lago de Annecy",
  "Roman Forum": "Foro Romano", "Grand Canal (Venice)": "Gran Canal", Positano: "Casas sobre el mar", Parthenon: "Partenón", "Oia, Greece": "Oía", "Hagia Sophia": "Santa Sofía",
  "Walls of Dubrovnik": "Murallas", "Schönbrunn Palace": "Palacio de Schönbrunn", "Charles Bridge": "Puente de Carlos", "Canals of Amsterdam": "Canales desde el aire", "Edinburgh Castle": "Castillo",
  "Skógafoss": "Cascada Skógafoss", "Tromsø": "Vista aérea", "Table Mountain": "Table Mountain desde la playa", Nungwi: "Playa de Nungwi", "Shibuya Crossing": "Cruce de Shibuya", "Kiyomizu-dera": "Templo Kiyomizu-dera",
  "Wat Arun": "Templo Wat Arun", Tegallalang: "Arrozales de Tegallalang", "Hoàn Kiếm Lake": "Lago Hoàn Kiếm", "Hawa Mahal": "Palacio Hawa Mahal", "Brooklyn Bridge": "Puente de Brooklyn",
  "Sugarloaf Mountain": "Pan de Azúcar", "Nahuel Huapi Lake": "Lago Nahuel Huapi", "Sydney Opera House": "Ópera", "Lake Wakatipu": "Lago Wakatipu", "Palace of Westminster": "Palacio de Westminster", "Metropolis Building": "Edificio Metrópolis",
};
const YEARS = [2023, 2025];

// Cuando el nombre también es el de una isla o región: identificador de la ciudad.
const IDS = { Zanzibar: 148730 };
// [nombre para geocodificar, país, artículo de en.wikipedia para la foto, etiquetas, texto editorial, días sugeridos]
const SEED = [
  ["Lisboa", "PT", "Alfama", "ciudad gastronomia cultura", "Colinas, azulejos y miradores sobre el Tajo.", "3–4"],
  ["Porto", "PT", "Dom Luís I Bridge", "ciudad gastronomia arquitectura", "Ribera, bodegas y puentes de hierro sobre el Duero.", "2–3"],
  ["Sevilla", "ES", "Plaza de España, Seville", "ciudad cultura arquitectura gastronomia", "Patios, palacios y vida en la calle.", "2–3"],
  ["Granada", "ES", "Alhambra", "cultura arquitectura", "La Alhambra frente a Sierra Nevada.", "2–3"],
  ["Donostia", "ES", "San Sebastián", "playa gastronomia tranquilo", "Una bahía urbana y una cocina que justifica el viaje.", "2–3"],
  ["Paris", "FR", "Pont Alexandre III", "ciudad cultura arquitectura gastronomia", "Museos, puentes y barrios que piden caminar.", "4–5"],
  ["London", "GB", "Palace of Westminster", "ciudad cultura arquitectura gastronomia", "Museos gratuitos, parques reales y el Támesis.", "4–5"],
  ["Barcelona", "ES", "Sagrada Família", "ciudad cultura arquitectura gastronomia playa", "Gaudí, barrios con vida y mar al final de la calle.", "3–4"],
  ["Madrid", "ES", "Metropolis Building", "ciudad cultura gastronomia", "Grandes museos y noches que empiezan tarde.", "3–4"],
  ["Annecy", "FR", "Lake Annecy", "naturaleza tranquilo", "Un lago alpino a la puerta de un casco antiguo con canales.", "2–3"],
  ["Rome", "IT", "Roman Forum", "ciudad cultura arquitectura gastronomia", "Dos mil años de ciudad superpuestos.", "3–5"],
  ["Venice", "IT", "Grand Canal (Venice)", "cultura arquitectura", "Una ciudad que se recorre a pie y por agua.", "2–3"],
  ["Positano", "IT", "Positano", "playa tranquilo", "Casas en vertical sobre la costa amalfitana.", "2–4"],
  ["Athens", "GR", "Parthenon", "cultura ciudad gastronomia", "La Acrópolis y, debajo, una capital muy viva.", "2–3"],
  ["Santorini", "GR", "Oia, Greece", "playa arquitectura", "Pueblos blancos en el borde de una caldera.", "3–4"],
  ["Istanbul", "TR", "Hagia Sophia", "ciudad cultura arquitectura gastronomia", "Dos continentes, bazares y transbordadores.", "3–5"],
  ["Dubrovnik", "HR", "Walls of Dubrovnik", "playa cultura arquitectura", "Murallas de piedra clara sobre el Adriático.", "2–3"],
  ["Vienna", "AT", "Schönbrunn Palace", "ciudad cultura arquitectura", "Palacios, música y cafés con periódico.", "2–4"],
  ["Prague", "CZ", "Charles Bridge", "ciudad cultura arquitectura", "Torres, puentes y calles empedradas.", "2–3"],
  ["Amsterdam", "NL", "Canals of Amsterdam", "ciudad cultura arquitectura", "Canales concéntricos, bicicletas y pintura.", "2–4"],
  ["Copenhagen", "DK", "Nyhavn", "ciudad gastronomia arquitectura", "Diseño, puerto y ritmo amable.", "2–4"],
  ["Edinburgh", "GB", "Edinburgh Castle", "ciudad cultura arquitectura", "Una ciudad construida sobre un volcán extinto.", "2–3"],
  ["Reykjavík", "IS", "Skógafoss", "naturaleza aventura", "Base para cascadas, glaciares y costa volcánica.", "4–7"],
  ["Tromsø", "NO", "Tromsø", "naturaleza aventura tranquilo", "Fiordos y noche polar al norte del círculo ártico.", "3–5"],
  ["Marrakesh", "MA", "Jemaa el-Fnaa", "cultura gastronomia arquitectura", "Zocos, jardines y patios tras los muros rojos.", "3–4"],
  ["Cape Town", "ZA", "Table Mountain", "naturaleza playa ciudad aventura", "Una montaña plana, dos océanos cerca y viñedos.", "4–6"],
  ["Zanzibar", "TZ", "Nungwi", "playa cultura", "Arena blanca y la ciudad de piedra suajili.", "4–7"],
  ["Tokyo", "JP", "Shibuya Crossing", "ciudad gastronomia cultura arquitectura", "Cientos de barrios dentro de una misma ciudad.", "4–7"],
  ["Kyoto", "JP", "Kiyomizu-dera", "cultura arquitectura tranquilo gastronomia", "Templos, jardines y casas de madera.", "3–4"],
  ["Bangkok", "TH", "Wat Arun", "ciudad gastronomia cultura", "Templos junto al río y cocina a cualquier hora.", "3–4"],
  ["Ubud", "ID", "Tegallalang", "naturaleza tranquilo cultura", "Arrozales en terraza y templos en el interior de Bali.", "3–5"],
  ["Hanoi", "VN", "Hoàn Kiếm Lake", "ciudad gastronomia cultura", "Lagos, casco antiguo y desayunos de caldo.", "2–4"],
  ["Jaipur", "IN", "Hawa Mahal", "cultura arquitectura", "Fachadas rosadas, fuertes y observatorios.", "2–3"],
  ["Singapore", "SG", "Marina Bay Sands", "ciudad gastronomia arquitectura", "Jardines verticales y mercados de comida.", "2–4"],
  ["New York", "US", "Brooklyn Bridge", "ciudad cultura arquitectura gastronomia", "Barrios, museos y un horizonte inconfundible.", "4–7"],
  ["Mexico City", "MX", "Palacio de Bellas Artes", "ciudad gastronomia cultura arquitectura", "Capas prehispánicas, coloniales y modernas.", "4–5"],
  ["Cusco", "PE", "Machu Picchu", "cultura aventura naturaleza", "Puerta del Valle Sagrado, a 3.400 metros.", "4–6"],
  ["Rio de Janeiro", "BR", "Sugarloaf Mountain", "playa naturaleza ciudad", "Morros de granito entre playas urbanas.", "3–5"],
  ["Buenos Aires", "AR", "Teatro Colón", "ciudad gastronomia cultura", "Librerías, parrillas y barrios con carácter.", "3–5"],
  ["San Carlos de Bariloche", "AR", "Nahuel Huapi Lake", "naturaleza aventura tranquilo", "Lagos andinos y senderos en la Patagonia.", "4–6"],
  ["Sydney", "AU", "Sydney Opera House", "ciudad playa arquitectura", "Una bahía, una ópera y playas de surf.", "4–5"],
  ["Queenstown", "NZ", "Lake Wakatipu", "naturaleza aventura", "Montañas y lago para pasar el día fuera.", "3–5"],
];

const get = async (url, tries = 4) => {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(40000) });
    if (r.ok) return r.json();
    if (r.status === 429) console.error("límite de peticiones, esperando", new URL(url).host);
    if (i >= tries - 1) throw new Error(`${r.status} ${url.slice(0, 120)}`);
    await new Promise((s) => setTimeout(s, r.status === 429 ? 20000 : 1500));
  }
};
const strip = (h = "") => h.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

// Algunos autores escriben una nota entera en el campo de autoría: se conserva el nombre, y la nota queda en la página enlazada.
const credit = (s) => s.length <= 80 ? s : s.match(/(?:taken|photo|picture|created) by ([^.,;(]{3,50})/i)?.[1].trim() ?? s.split(/[.;(]/)[0].slice(0, 80);

const old = JSON.parse(await readFile("data/catalog.json", "utf8").catch(() => "null"));
const overrides = JSON.parse(await readFile("scripts/photo-overrides.json", "utf8").catch(() => "{}"));

async function base([q, cc, article, tags, blurb, days]) {
  // Lo ya descargado se conserva: solo se pide lo nuevo o lo que tiene una foto elegida a mano.
  const had = old?.destinations.find((o) => o.photo.article === article && (!overrides[q] || o.photo.file === overrides[q]));
  if (had) return { ...had, name: NAMES[had.name] ?? had.name, country: COUNTRIES[had.country] ?? had.country, tags: tags.split(" "), blurb, days, photo: { ...had.photo, subject: SUBJECTS[article] ?? article } };
  const g = await get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=10&language=es`);
  const hit = (g.results ?? []).filter((r) => r.country_code === cc && (!IDS[q] || r.id === IDS[q])).sort((a, b) => (b.population ?? 0) - (a.population ?? 0))[0];
  if (!hit) throw new Error(`sin geocodificar: ${q}`);
  let file = overrides[q];
  if (!file) {
    const p = await get(`https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageprops|pageimages&piprop=name&titles=${encodeURIComponent(article)}`);
    file = Object.values(p.query.pages)[0].pageimage;
    if (!file) throw new Error(`sin foto: ${article}`);
  }
  const i = await get(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1920&titles=${encodeURIComponent("File:" + file)}`);
  const info = Object.values(i.query.pages)[0].imageinfo?.[0];
  if (!info) throw new Error(`sin info de foto: ${file}`);
  const m = info.extmetadata;
  return {
    id: hit.id, name: NAMES[hit.name] ?? hit.name, country: COUNTRIES[hit.country] ?? hit.country, cc, lat: hit.latitude, lon: hit.longitude, tz: hit.timezone,
    tags: tags.split(" "), blurb, days,
    photo: {
      url: info.thumburl.split("?")[0], page: info.descriptionurl, subject: SUBJECTS[article] ?? article, article, file,
      author: credit(strip(m.Artist?.value)) || "Autor en Commons", license: strip(m.LicenseShortName?.value), w: info.width, h: info.height,
    },
  };
}

async function climate(list) {
  const u = `https://archive-api.open-meteo.com/v1/archive?latitude=${list.map((d) => d.lat).join(",")}&longitude=${list.map((d) => d.lon).join(",")}` +
    `&start_date=${YEARS[0]}-01-01&end_date=${YEARS[1]}-12-31&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=UTC`;
  const res = [].concat(await get(u));
  res.forEach((r, k) => {
    const acc = Array.from({ length: 12 }, () => ({ hi: 0, lo: 0, wet: 0, n: 0 }));
    r.daily.time.forEach((t, j) => {
      const a = acc[+t.slice(5, 7) - 1], hi = r.daily.temperature_2m_max[j];
      if (hi == null) return;
      a.hi += hi; a.lo += r.daily.temperature_2m_min[j]; a.wet += r.daily.precipitation_sum[j] >= 1 ? 1 : 0; a.n++;
    });
    list[k].climate = acc.map((a) => ({ hi: Math.round(a.hi / a.n), lo: Math.round(a.lo / a.n), wet: Math.round(a.wet / (YEARS[1] - YEARS[0] + 1)) }));
  });
}

const out = [];
for (let i = 0; i < SEED.length; i += 5) {
  const part = await Promise.allSettled(SEED.slice(i, i + 5).map(base));
  part.forEach((p, j) => (p.status === "fulfilled" ? out.push(p.value) : console.error("FALLO", SEED[i + j][0], p.reason.message)));
}
// La climatología no cambia: se reutiliza la ya descargada.
for (const d of out) d.climate = old?.destinations.find((o) => o.id === d.id)?.climate;
const missing = out.filter((d) => !d.climate);
for (let i = 0; i < missing.length; i += 8) await climate(missing.slice(i, i + 8));

await mkdir("data", { recursive: true });
await writeFile("data/catalog.json", JSON.stringify({
  generatedAt: new Date().toISOString(),
  climateSource: `Media ${YEARS.join("–")} de reanálisis ERA5 (Open-Meteo)`,
  destinations: out,
}, null, 1));
console.log(`${out.length}/${SEED.length} destinos`);
