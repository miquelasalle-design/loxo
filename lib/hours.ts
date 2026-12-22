import OpeningHours from "opening_hours";
import type { OpenFn } from "./planner.ts";
import type { Place } from "./types.ts";

/** Evalúa la cadena opening_hours en hora local del lugar. null = no se puede saber. */
export function openCheck(cc: string): OpenFn {
  return (p, date, start, end) => {
    if (!p.hours) return null;
    try {
      const oh = parse(p, cc);
      const [y, m, d] = date.split("-").map(Number);
      const at = (min: number) => new Date(y, m - 1, d, 0, min);
      if (oh.getUnknown(at(start))) return null;
      return [start, (start + end) / 2, end - 1].every((t) => oh.getState(at(t)));
    } catch { return null; }
  };
}

const parse = (p: Place, cc: string) =>
  new OpeningHours(p.hours!, { lat: String(p.lat), lon: String(p.lon), address: { country_code: cc.toLowerCase(), state: "" } } as ConstructorParameters<typeof OpeningHours>[1]);
