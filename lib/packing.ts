import type { CheckItem, ClimateMonth, TripBrief } from "./types.ts";

const item = (group: string, text: string): CheckItem => ({ id: Math.random().toString(36).slice(2, 10), group, text, done: false });

/** Lista base según duración, viajeros e intereses. Sin suposiciones sobre el tiempo. */
export function packingList(b: TripBrief): CheckItem[] {
  const nights = b.stops.reduce((n, s) => n + s.nights, 0), sets = Math.min(nights + 1, 7);
  return [
    ...["Documento de identidad o pasaporte en vigor", "Comprobar requisitos de entrada", "Billetes y confirmaciones", "Seguro de viaje", "Tarjetas y algo de efectivo"].map((t) => item("Documentos", t)),
    item("Ropa", `Ropa interior y calcetines, ${sets} mudas`), item("Ropa", `Camisetas o camisas, ${sets}`), item("Ropa", `Pantalones o faldas, ${Math.max(1, Math.ceil(sets / 3))}`), item("Ropa", "Pijama"),
    ...(nights > 7 ? [item("Ropa", "Planear una lavadora a mitad de viaje")] : []),
    item("Calzado", b.maxWalkKm >= 6 ? "Zapatillas cómodas ya usadas" : "Calzado cómodo"),
    ...(b.interests.includes("naturaleza") ? [item("Calzado", "Calzado de senderismo")] : []),
    ...(b.interests.includes("playa") ? [item("Ropa", "Bañador"), item("Higiene", "Toalla ligera")] : []),
    ...["Cepillo y pasta de dientes", "Medicación personal", "Protector solar"].map((t) => item("Higiene", t)),
    ...["Móvil y cargador", "Batería externa", "Adaptador de enchufe, si hace falta"].map((t) => item("Electrónica", t)),
    ...(b.children ? [item("Menores", "Documentación de cada menor"), item("Menores", "Muda extra y entretenimiento para el trayecto")] : []),
  ];
}

/** Añadidos según el clima histórico del mes (se etiqueta como tal en pantalla). */
export function climateItems(c: ClimateMonth): string[] {
  return [
    ...(c.lo <= 3 ? ["Abrigo, gorro y guantes"] : c.lo <= 10 ? ["Chaqueta de abrigo"] : c.lo <= 17 ? ["Una capa ligera para la noche"] : []),
    ...(c.hi >= 27 ? ["Gorra y botella de agua"] : []),
    ...(c.wet >= 8 ? ["Chubasquero o paraguas plegable"] : []),
  ];
}
