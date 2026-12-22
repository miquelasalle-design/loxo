import type { Metadata } from "next";
import data from "@/data/transporte.json";

export const metadata: Metadata = { title: "Fuentes de transporte" };

/** Atribución de los horarios cargados en el servidor propio. La licencia de cada operador la exige. */
export default function Sources() {
  return (
    <div className="wrap page stack" style={{ maxWidth: 680, gap: 28 }}>
      <h1>Fuentes de transporte</h1>
      {data.ciudades.map((c) => (
        <section key={c.id} className="stack" style={{ gap: 10 }}>
          <h2 style={{ fontSize: "1.2rem" }}>{c.ciudad}</h2>
          {c.horarios.filter((x) => x.comercial !== "sin-confirmar" || process.env.INCLUIR_SIN_CONFIRMAR === "1").map((x) => (
            <p key={x.tag} className="row between"><span>{x.operador}</span><a className="link small" href={x.terminos} target="_blank" rel="noreferrer">{x.licencia}</a></p>
          ))}
        </section>
      ))}
      <p className="small muted">Mapas y direcciones: © colaboradores de <a className="link" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>, ODbL.</p>
    </div>
  );
}
