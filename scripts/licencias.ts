// Comprueba si la configuración sirve para un producto comercial. Termina con error si falta algo: útil antes de publicar.
// No muestra ninguna clave.
import { existsSync } from "node:fs";
import { base, commercial, replaced, SOURCES, type SourceId } from "../lib/server/sources.ts";

for (const f of [".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);
let missing = 0;
for (const id of Object.keys(SOURCES) as SourceId[]) {
  const s = SOURCES[id], ok = replaced(id);
  if (!ok) missing++;
  console.log(`${ok ? "LISTO" : "FALTA"}  ${s.what}${ok ? "" : `\n       ${s.why} (${s.verdict}).\n       ${s.fix}. Variable: ${s.env}\n       ${s.terms}`}`);
}
console.log(`\nModo comercial (LOXO_COMMERCIAL=1): ${commercial() ? "activado" : "desactivado"}`);
if (commercial()) for (const id of Object.keys(SOURCES) as SourceId[]) try { base(id); } catch (e) { console.log("Bloqueado: " + (e as Error).message); }
console.log(missing ? `Faltan ${missing} de ${Object.keys(SOURCES).length} fuentes para uso comercial.` : "Todas las fuentes tienen sustituto configurado.");
process.exitCode = missing || !commercial() ? 1 : 0;
