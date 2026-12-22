"use client";
import { useSyncExternalStore } from "react";

const watch = (f: () => void) => { const o = new MutationObserver(f); o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); return () => o.disconnect(); };
/** Tema aplicado. Las preferencias se leen después del primer dibujo, así que puede cambiar al poco de abrir. */
export const useDark = () => useSyncExternalStore(watch, () => document.documentElement.dataset.theme === "oscuro", () => false);
