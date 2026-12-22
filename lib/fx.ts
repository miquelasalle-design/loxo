"use client";
/** Tipos de cambio compartidos por toda la app. Sin red se usan los últimos guardados, y se avisa. */
import { createStore, get, set } from "idb-keyval";
import { useEffect, useSyncExternalStore } from "react";
import { api } from "./client";
import type { Rates } from "./currency";

interface S { data?: Rates; old: boolean; error?: string }
let s: S = { old: false }, asked = 0;
const subs = new Set<() => void>(), put = (n: S) => { s = n; subs.forEach((f) => f()); };
const db = () => createStore("loxo-fx", "kv");
const HOURS = 6;

export async function loadRates(): Promise<Rates | undefined> {
  if (Date.now() - asked < 60_000 && s.data) return s.data;
  asked = Date.now();
  if (!s.data) { const kept = await get<Rates>("rates", db()).catch(() => undefined); if (kept && !s.data) put({ data: kept, old: Date.now() - Date.parse(kept.fetchedAt) > HOURS * 36e5 }); }
  if (s.data && !s.old) return s.data;
  try { const d = await api<Rates>("rates", {}); put({ data: d, old: false }); void set("rates", d, db()).catch(() => {}); }
  catch (e) { put({ ...s, old: !!s.data, error: (e as Error).message }); }
  return s.data;
}
const EMPTY: S = { old: false };
export function useRates() {
  useEffect(() => { void loadRates(); }, []);
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => s, () => EMPTY);
}
