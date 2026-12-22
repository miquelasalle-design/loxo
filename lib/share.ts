"use client";
/**
 * Compartir sin servidor: el itinerario viaja comprimido en el fragmento del enlace (#), que el navegador
 * nunca envía a la red. No incluye reservas, gastos, diario ni notas.
 */
import { fmtDate } from "./geo";
import type { Trip } from "./types";

const pipe = async (data: Uint8Array | string, s: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([data as BlobPart]).stream().pipeThrough(s as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());
const b64 = (u: Uint8Array) => { let s = ""; u.forEach((x) => { s += String.fromCharCode(x); }); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const raw = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** Copia pública del viaje: lo justo para verlo y guardarlo. El alojamiento tampoco se comparte. */
export const publicTrip = (t: Trip): Trip => ({
  ...t, pool: [], bookings: [], expenses: [], checklist: [], journal: [], people: ["Yo"], legs: undefined,
  brief: { ...t.brief, budget: undefined, must: [], avoid: [], stops: t.brief.stops.map((s) => ({ ...s, lodging: undefined })) },
  days: t.days.map((d) => ({ ...d, items: d.items.map(({ notes: _, access: __, leg, done: ___, ...i }) => ({ ...i, ...(leg ? { leg: { meters: leg.meters, minutes: leg.minutes, mode: leg.mode === "transporte" ? "coche" as const : leg.mode, status: "estimado" as const } } : {}), place: i.place && { ...i.place, hours: undefined, website: undefined } })) })),
});
export const shareLink = async (t: Trip) => `${location.origin}/compartido#${b64(await pipe(JSON.stringify(publicTrip(t)), new CompressionStream("deflate-raw")))}`;
export async function readShared(hash: string): Promise<Trip> {
  const t = JSON.parse(new TextDecoder().decode(await pipe(raw(hash.replace(/^#/, "")), new DecompressionStream("deflate-raw")))) as Trip;
  if (typeof t?.title !== "string" || !Array.isArray(t.days) || !t.days.every((d) => Array.isArray(d.items)) || !t.brief?.stops?.length) throw new Error("Enlace no válido");
  return t;
}

/** Comparte con el menú del sistema; si no existe, copia el enlace. Devuelve qué ha hecho. */
export async function share(title: string, url: string): Promise<"compartido" | "copiado" | "cancelado"> {
  if (navigator.share && matchMedia("(pointer: coarse)").matches) try { await navigator.share({ title, url }); return "compartido"; } catch (e) { if ((e as Error).name === "AbortError") return "cancelado"; }
  await navigator.clipboard.writeText(url);
  return "copiado";
}

/** Imagen vertical 1080 × 1350 con la portada, el título y las paradas destacadas. */
export async function postcard(t: Trip): Promise<Blob> {
  const W = 1080, H = 1350, c = document.createElement("canvas"), g = c.getContext("2d")!;
  c.width = W; c.height = H;
  const photos = [t.cover, ...t.days.flatMap((d) => d.items.map((i) => i.place?.photo))].filter((p, i, a) => p && a.findIndex((x) => x?.url === p.url) === i).slice(0, 4) as NonNullable<Trip["cover"]>[];
  const imgs = await Promise.all(photos.map((p, i) => new Promise<HTMLImageElement | null>((ok) => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => ok(im); im.onerror = () => ok(null); im.src = p.url.replace(/\/\d+px-/, i ? "/500px-" : "/1280px-"); })));
  const put = (im: HTMLImageElement | null, x: number, y: number, w: number, h: number, r: number) => {
    g.save(); g.beginPath(); g.roundRect(x, y, w, h, r); g.clip(); g.fillStyle = "#dfe2e7"; g.fillRect(x, y, w, h);
    if (im) { const k = Math.max(w / im.width, h / im.height); g.drawImage(im, x + (w - im.width * k) / 2, y + (h - im.height * k) / 2, im.width * k, im.height * k); }
    g.restore();
  };
  g.fillStyle = "#f5f6f8"; g.fillRect(0, 0, W, H);
  const small = imgs.slice(1).map((im, i) => ({ im, p: photos[i + 1] })).filter((x) => x.im);
  put(imgs[0], 40, 40, W - 80, small.length === 3 ? 780 : 1010, 44);
  if (small.length === 3) small.forEach((x, i) => put(x.im, 40 + i * 340, 840, 320, 210, 30));
  const font = getComputedStyle(document.body).fontFamily;
  g.fillStyle = "#15171b"; let size = 84; g.font = `650 ${size}px ${font}`;
  while (g.measureText(t.title).width > W - 100 && size > 34) g.font = `650 ${size -= 4}px ${font}`;
  g.fillText(t.title, 46, 1160);
  g.fillStyle = "#646a74"; g.font = `400 36px ${font}`;
  g.fillText(`${fmtDate(t.brief.start, { day: "numeric", month: "long" })} – ${fmtDate(t.days[t.days.length - 1].date, { day: "numeric", month: "long", year: "numeric" })}`, 48, 1222);
  g.font = `400 19px ${font}`;
  const used = [photos[0], ...(small.length === 3 ? small.map((x) => x.p) : [])].filter(Boolean);
  g.fillText(`Fotos: ${used.map((p) => `${p.author ?? "Wikimedia Commons"} (${p.license ?? "ver fuente"})`).join(", ")}`, 48, 1302, W - 220);
  g.fillStyle = "#15171b"; g.font = `650 34px ${font}`; g.textAlign = "right"; g.fillText("Loxo", W - 48, 1306);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("No se ha podido crear la imagen."))), "image/jpeg", 0.9));
}
