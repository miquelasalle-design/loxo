import index from "@/data/landmarks.json";
import type { Place } from "./types";

/** Monumentos con volumetría abierta en OpenStreetMap. Los que no la tienen no aparecen aquí: no se inventan. */
export interface Landmark { id: string; name: string; center: [number, number]; radius: number; height: number; parts: number; fetchedAt: string }
export const LANDMARKS = index as unknown as Landmark[];
export const modelOf = (p?: Place) => LANDMARKS.find((l) => p && p.id === `wd:${l.id}`);
