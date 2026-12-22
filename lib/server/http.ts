/**
 * Cliente HTTP de proveedores: caché en disco, cola por servidor, tiempo límite,
 * reintentos acotados y cortacircuitos. Si todo falla, lanza: nunca devuelve datos de relleno.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

// En Vercel solo se puede escribir en la carpeta temporal, que además se vacía a menudo: allí ayuda la caché de la red (ver app/api).
const DIR = process.env.VERCEL ? path.join(tmpdir(), "loxo") : path.join(process.cwd(), ".cache", "providers");
// Wikimedia da más cupo a quien se identifica con un contacto: se define al desplegar.
const UA = process.env.LOXO_USER_AGENT || "LoxoTravelApp/0.1 (server-side cache; low volume)";
const GAP: Record<string, number> = { "wikimedia.org": 250, "api.transitous.org": 350 };

export class ProviderError extends Error {
  provider: string;
  constructor(provider: string, message: string) { super(`${provider}: ${message}`); this.provider = provider; }
}

export interface Cached<T> { data: T; fetchedAt: string }

const queues = new Map<string, Promise<unknown>>();
const brokenUntil = new Map<string, number>();
const inflight = new Map<string, Promise<Cached<unknown>>>();

/** Una petición simultánea por servidor: es lo que piden los servicios comunitarios. */
function enqueue<T>(host: string, job: () => Promise<T>): Promise<T> {
  const run = (queues.get(host) ?? Promise.resolve()).then(job, job);
  queues.set(host, run.catch(() => {}));
  return run;
}

export interface Opts { ttl: number; timeout?: number; tries?: number; body?: string; valid?: (d: unknown) => boolean }

export async function getJSON<T>(url: string, o: Opts): Promise<Cached<T>> {
  const key = createHash("sha1").update(url + (o.body ?? "")).digest("hex");
  const file = path.join(DIR, key + ".json");
  const hit = await readFile(file, "utf8").then((s) => JSON.parse(s) as Cached<T>).catch(() => null);
  if (hit && Date.now() - Date.parse(hit.fetchedAt) < o.ttl * 1000) return hit;
  const running = inflight.get(key);
  if (running) return running as Promise<Cached<T>>;
  const job = load<T>(url, o, file).catch((e) => {
    // Un dato caducado, con su fecha real a la vista, es mejor que ninguno.
    if (hit) return hit;
    throw e;
  }).finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

async function load<T>(url: string, o: Opts, file: string): Promise<Cached<T>> {
  // Wikimedia aplica un único límite por IP a todos sus dominios: comparten cola.
  const h = new URL(url).host, host = /\.(wikipedia|wikidata|wikimedia|wikivoyage)\.org$/.test(h) ? "wikimedia.org" : h, tries = o.tries ?? 2;
  const check = () => { if ((brokenUntil.get(host) ?? 0) > Date.now()) throw new ProviderError(host, "no disponible temporalmente"); };
  check();
  return enqueue(host, async () => {
    check(); // El corte pudo saltar mientras esta petición esperaba en la cola.
    if (GAP[host]) await new Promise((s) => setTimeout(s, GAP[host]));
    let msg = "", pause = 60;
    for (let i = 0; i < tries; i++) {
      try {
        const r = await fetch(url, {
          method: o.body ? "POST" : "GET", body: o.body, cache: "no-store",
          headers: { "User-Agent": UA, Accept: "application/json", ...(o.body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
          signal: AbortSignal.timeout(o.timeout ?? 12000),
        });
        if (r.ok) {
          const data = (await r.json()) as T;
          // MediaWiki devuelve sus errores (saturación, cupo) con estado 200: no deben guardarse como «cero resultados».
          const err = (data as { error?: { code?: string } } | null)?.error;
          if (err) throw new Error(`error ${err.code ?? "del proveedor"}`);
          if (o.valid && !o.valid(data)) throw new Error("respuesta no válida");
          const out = { data, fetchedAt: new Date().toISOString() };
          // Sin disco disponible, el dato recién leído sigue sirviendo.
          await mkdir(DIR, { recursive: true }).catch(() => {});
          const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}`;
          await writeFile(tmp, JSON.stringify(out)).then(() => rename(tmp, file)).catch(() => {});
          return out;
        }
        msg = `HTTP ${r.status}`;
        if (r.status < 500 && r.status !== 429) break;
        const asked = Number(r.headers.get("retry-after")) || 0;
        pause = Math.min(600, Math.max(pause, asked));
        // Si piden esperar más de lo que aguanta una pantalla, se corta y actúa el respaldo.
        if (asked > 8) break;
        const wait = r.status === 429 ? asked || 3 : 1;
        if (i < tries - 1) await new Promise((s) => setTimeout(s, wait * 1000));
      } catch (e) {
        msg = e instanceof Error ? e.message : String(e);
        if (i < tries - 1) await new Promise((s) => setTimeout(s, 1500));
      }
    }
    if (!/HTTP 4(?!29)/.test(msg)) brokenUntil.set(host, Date.now() + pause * 1000);
    throw new ProviderError(host, msg);
  });
}
