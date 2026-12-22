import type { Place } from "./types";

/** Lugar elegido en otra pantalla que el mapa debe abrir. Vive en memoria: la dirección lleva solo las coordenadas. */
export const handoff: { place?: Place; route?: boolean } = {};
