// Reúne en subir-a-github/ solo lo que se publica, repartido en tandas: GitHub admite 100 archivos por subida desde el navegador.
// Se detiene si encuentra algo con aspecto de clave o de dato personal. No envía nada a internet.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const OUT = "subir-a-github", BATCHES = { "1": ["app", "components", "lib", "docs", "infra", "scripts", "tests"], "2": ["data", "public", ".env.example", ".gitignore", "LICENSE", "README.md", "next.config.ts", "package.json", "package-lock.json", "tsconfig.json", "vercel.json"] };
const SKIP = [/^public\/maplibre-gl-worker\.mjs$/, /^infra\/datos(\/|$)/, /(^|\/)\.env(?!\.example$)/, /(^|\/)node_modules(\/|$)/];
const user = path.basename(homedir());
const BAD = [[/sk-ant-[\w-]{8,}/, "clave de Anthropic"], [/-----BEGIN [A-Z ]*PRIVATE KEY/, "clave privada"], [/[A-Z]:[\\/]+Users[\\/]/i, "ruta de este equipo"], [new RegExp("[\\\\/]" + user.replace(/[^\w]/g, "\\$&") + "[\\\\/]", "i"), "nombre de usuario"], [/[\w.+-]+@(gmail|hotmail|outlook|yahoo|icloud)\.\w+/i, "correo personal"], [/^[ \t]*[A-Z_]*(KEY|TOKEN|SECRET)=[^\s$#]+/m, "clave con valor"]];

const walk = (f) => { const p = f.replaceAll("\\", "/"); if (SKIP.some((r) => r.test(p))) return []; return statSync(f).isDirectory() ? readdirSync(f).flatMap((x) => walk(path.join(f, x))) : [p]; };
const plan = Object.entries(BATCHES).map(([n, roots]) => [n, roots.flatMap(walk)]);
const found = plan.flatMap(([, files]) => files).flatMap((f) => { const s = readFileSync(f, "utf8"); return BAD.filter(([r]) => r.test(s)).map(([, w]) => `${f}: ${w}`); });
if (found.length) { console.error("No se ha preparado nada. Revisa:\n" + found.join("\n")); process.exit(1); }
if (existsSync(OUT)) rmSync(OUT, { recursive: true });
for (const [n, files] of plan) {
  if (files.length > 100) { console.error(`La tanda ${n} tiene ${files.length} archivos y el máximo es 100.`); process.exit(1); }
  for (const f of files) { const to = path.join(OUT, n, f); mkdirSync(path.dirname(to), { recursive: true }); cpSync(f, to); }
  console.log(`Tanda ${n}: ${files.length} archivos, ${(files.reduce((a, f) => a + statSync(f).size, 0) / 1e6).toFixed(1)} MB`);
}
console.log("Listo en " + OUT + "/. Sin claves ni datos personales reconocibles.");
