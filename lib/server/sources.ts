/**
 * Qué servidor usa cada fuente y si puede usarse en un producto comercial.
 * Con LOXO_COMMERCIAL=1, una fuente pública que no lo permite (o no lo aclara) no se consulta nunca:
 * hay que indicar un servidor propio o contratado. Condiciones leídas el 22 de diciembre de 2026.
 */
export type SourceId = "transit" | "weather" | "routing" | "geocoder" | "overpass" | "holidays";

interface Source {
  what: string; public: string;
  /** Variable de entorno que la sustituye. */ env: string;
  verdict: "prohibido" | "sin confirmar"; why: string; terms: string; fix: string;
}
export const SOURCES: Record<SourceId, Source> = {
  transit: { what: "Transporte público", public: "https://api.transitous.org", env: "MOTIS_URL", verdict: "prohibido", why: "Transitous excluye el uso comercial y pide código abierto", terms: "https://transitous.org/api/", fix: "Alojar MOTIS con los horarios de tus ciudades" },
  weather: { what: "Tiempo, clima y buscador de ciudades", public: "https://api.open-meteo.com", env: "OPEN_METEO_KEY", verdict: "prohibido", why: "Open-Meteo gratis es solo para uso no comercial", terms: "https://open-meteo.com/en/terms", fix: "Contratar Open-Meteo Professional (Standard no incluye el clima histórico)" },
  overpass: { what: "Horarios y cocina de los locales", public: "https://overpass-api.de/api/interpreter", env: "OVERPASS_URL", verdict: "prohibido", why: "Su política excluye casi todo uso comercial", terms: "https://wiki.openstreetmap.org/wiki/Overpass_API", fix: "Alojar Overpass o contratarlo. Sin él, los locales salen sin horario" },
  geocoder: { what: "Direcciones y locales", public: "https://photon.komoot.io", env: "PHOTON_URL", verdict: "sin confirmar", why: "Sus responsables lo ofrecen para pruebas, sin garantías", terms: "https://github.com/komoot/photon", fix: "Alojar Photon" },
  routing: { what: "Rutas a pie, en bici y en coche", public: "https://routing.openstreetmap.de/routed-{mode}", env: "OSRM_URL", verdict: "sin confirmar", why: "No se han podido leer las condiciones de FOSSGIS", terms: "https://www.fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/", fix: "Alojar OSRM con los perfiles foot, bike y car" },
  holidays: { what: "Festivos fuera de OpenHolidays", public: "https://nagerholidays.com", env: "NAGER_SPONSOR", verdict: "prohibido", why: "Nager.Date pide patrocinio para uso comercial", terms: "https://nagerholidays.com/termsofservice", fix: "Patrocinar Nager.Date y poner NAGER_SPONSOR=1. Sin él, esos países salen sin festivos" },
};

export class NotLicensed extends Error {
  /** Lo que lee quien viaja; el mensaje completo es para el registro. */
  get shown() { return `${this.what}: todavía no disponible.`; }
  what: string;
  constructor(id: SourceId) { super(`${SOURCES[id].what}: falta configurar un proveedor apto para uso comercial (${SOURCES[id].env}).`); this.what = SOURCES[id].what; }
}

type Env = Record<string, string | undefined>;
export const commercial = (env: Env = process.env) => env.LOXO_COMMERCIAL === "1";
/** ¿Hay un sustituto configurado? */
export const replaced = (id: SourceId, env: Env = process.env) => !!env[SOURCES[id].env]?.trim();

/** Raíz del servidor, sin barra final. Lanza si no puede usarse en modo comercial. */
export function base(id: SourceId, env: Env = process.env): string {
  const s = SOURCES[id], own = replaced(id, env);
  if (!own && commercial(env)) throw new NotLicensed(id);
  // En estas dos la variable es un permiso, no una dirección.
  return (own && id !== "weather" && id !== "holidays" ? env[s.env]!.trim() : s.public).replace(/\/+$/, "");
}

/** Open-Meteo: con clave cambia el servidor y se añade `apikey`. */
export function meteo(sub: "api" | "archive-api" | "geocoding-api", path: string, env: Env = process.env): string {
  base("weather", env);
  const key = env.OPEN_METEO_KEY?.trim();
  return `https://${key ? "customer-" : ""}${sub}.open-meteo.com${path}${key ? `&apikey=${encodeURIComponent(key)}` : ""}`;
}
