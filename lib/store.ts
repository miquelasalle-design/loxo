"use client";
/**
 * Almacén local-first: todo vive en IndexedDB del dispositivo. Funciona sin conexión y sin cuenta.
 * La interfaz (saveTrip/updateTrip/...) es el punto donde se conectará la sincronización con servidor.
 */
import { createStore, del, get, set, clear } from "idb-keyval";
import { useSyncExternalStore } from "react";
import type { Interest, Pace, Photo, Place, Trip } from "./types";

export interface Saved { id: string; name: string; lat: number; lon: number; collection: string; photo?: Photo; cityId?: number; place?: Place; subtitle?: string }
export interface Prefs { currency: string; pace: Pace; interests: Interest[]; maxWalkKm: number; theme: "auto" | "claro" | "oscuro"; name?: string; alerts?: boolean; origin?: { name: string; lat: number; lon: number } }
export interface State { ready: boolean; trips: Trip[]; saved: Saved[]; prefs: Prefs; searches: string[] }

const PREFS: Prefs = { currency: "EUR", pace: "equilibrado", interests: [], maxWalkKm: 8, theme: "auto" };
const EMPTY: State = { ready: false, trips: [], saved: [], prefs: PREFS, searches: [] };
let state = EMPTY, started = false;
const subs = new Set<() => void>();
const undo = new Map<string, Trip[]>();
const db = () => createStore("loxo", "kv");
let persistError = false;

function commit(patch: Partial<State>, write = true) {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
  if (write) for (const k of Object.keys(patch) as (keyof State)[]) set(k, state[k], db()).then(() => { persistError = false; }, () => { persistError = true; });
}
export const hasPersistError = () => persistError;

async function start() {
  if (started) return;
  started = true;
  try {
    const [trips, saved, prefs, searches] = await Promise.all([get("trips", db()), get("saved", db()), get("prefs", db()), get("searches", db())]);
    commit({ trips: trips ?? [], saved: saved ?? [], prefs: { ...PREFS, ...prefs }, searches: searches ?? [], ready: true }, false);
  } catch { persistError = true; commit({ ready: true }, false); }
  // Mantiene sincronizadas varias pestañas del mismo navegador.
  const ch = "BroadcastChannel" in window ? new BroadcastChannel("loxo") : null;
  ch?.addEventListener("message", async () => { commit({ trips: (await get("trips", db())) ?? [], saved: (await get("saved", db())) ?? [] }, false); });
  notify = () => setTimeout(() => ch?.postMessage(1), 60);
}
let notify = () => {};

const subscribe = (f: () => void) => { subs.add(f); void start(); return () => { subs.delete(f); }; };
export const useStore = () => useSyncExternalStore(subscribe, () => state, () => EMPTY);
export const useTrip = (id: string) => { const s = useStore(); return { ready: s.ready, trip: s.trips.find((t) => t.id === id) }; };
export const getTrip = (id: string) => state.trips.find((t) => t.id === id);

export function saveTrip(t: Trip) { commit({ trips: [t, ...state.trips.filter((x) => x.id !== t.id)] }); notify(); }
/** `silent`: ajuste automático (p. ej. tiempos reales de ruta) que no cuenta como paso de «Deshacer». */
export function updateTrip(id: string, fn: (t: Trip) => Trip, silent = false) {
  const cur = getTrip(id);
  if (!cur) return;
  if (!silent) undo.set(id, [...(undo.get(id) ?? []).slice(-19), cur]);
  commit({ trips: state.trips.map((t) => (t.id === id ? { ...fn(t), updatedAt: new Date().toISOString() } : t)) });
  notify();
}
export const canUndo = (id: string) => (undo.get(id)?.length ?? 0) > 0;
export function undoTrip(id: string) {
  const prev = undo.get(id)?.pop();
  if (prev) { commit({ trips: state.trips.map((t) => (t.id === id ? prev : t)) }); notify(); }
}
export async function deleteTrip(id: string) {
  const t = getTrip(id);
  commit({ trips: state.trips.filter((x) => x.id !== id) });
  await Promise.all((t?.journal ?? []).flatMap((j) => j.photos).map((p) => del(p, db())));
  notify();
}

export function toggleSaved(s: Saved) {
  commit({ saved: state.saved.some((x) => x.id === s.id) ? state.saved.filter((x) => x.id !== s.id) : [s, ...state.saved] });
  notify();
}
export const moveSaved = (id: string, collection: string) => commit({ saved: state.saved.map((s) => (s.id === id ? { ...s, collection } : s)) });
export const setPrefs = (p: Partial<Prefs>) => commit({ prefs: { ...state.prefs, ...p } });
export const addSearch = (q: string) => commit({ searches: [q, ...state.searches.filter((x) => x !== q)].slice(0, 8) });
export const clearSearches = () => commit({ searches: [] });

/** Fotos del diario: se reducen antes de guardarse para no agotar el espacio. */
export async function putPhoto(file: File) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
  if (!blob) throw new Error("No se ha podido leer la foto.");
  const id = "photo:" + crypto.randomUUID();
  await set(id, blob, db());
  return id;
}
export const getPhoto = (id: string) => get<Blob>(id, db());
export const deletePhoto = (id: string) => del(id, db());

export const exportAll = () => JSON.stringify({ app: "loxo", version: 1, exportedAt: new Date().toISOString(), trips: state.trips, saved: state.saved, prefs: state.prefs }, null, 2);
export function importTrips(text: string) {
  const d = JSON.parse(text) as { app?: string; trips?: Trip[] };
  if (d.app !== "loxo" || !Array.isArray(d.trips) || !d.trips.every((t) => t.id && Array.isArray(t.days) && t.brief?.stops?.length)) throw new Error("El archivo no es una copia de Loxo.");
  // Un viaje importado nunca pisa al existente.
  const fresh = d.trips.map((t) => (getTrip(t.id) ? { ...t, id: crypto.randomUUID(), title: `${t.title} (copia)` } : t));
  commit({ trips: [...fresh, ...state.trips] });
  return fresh.length;
}
export async function wipe() { await clear(db()); undo.clear(); state = { ...EMPTY, ready: true }; subs.forEach((f) => f()); notify(); }
