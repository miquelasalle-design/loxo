"use client";
import { ArrowLeftRight, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { openConverter } from "@/components/Price";
import { Finder, Modal, Stepper, toast } from "@/components/ui";
import { download } from "@/lib/client";
import { CURRENCIES, currencyName } from "@/lib/currency";
import { InstallRow } from "@/components/Install";
import { exportAll, setPrefs, useStore, wipe, type Prefs } from "@/lib/store";
import type { Interest, Pace } from "@/lib/types";

const INTERESTS: [Interest, string][] = [["historia", "Historia"], ["museos", "Museos"], ["arquitectura", "Arquitectura"], ["barrios", "Barrios"], ["gastronomia", "Gastronomía"], ["naturaleza", "Naturaleza"], ["miradores", "Miradores"], ["playa", "Playa"], ["ocio", "Ocio"]];
const SOURCES: [string, string, string][] = [
  ["Mapas y lugares", "OpenStreetMap, OpenFreeMap, Photon y Overpass", "https://www.openstreetmap.org/copyright"], ["Modelos 3D", "OpenStreetMap, licencia ODbL", "https://wiki.openstreetmap.org/wiki/Simple_3D_Buildings"],
  ["Información y fotos", "Wikipedia, Wikidata, Wikivoyage y Wikimedia Commons", "https://commons.wikimedia.org"], ["Transporte público", "Transitous y las fuentes de cada operador", "https://transitous.org/sources/"], ["Transporte de Londres", "Powered by TfL Open Data", "https://tfl.gov.uk/info-for/open-data-users/"],
  ["Rutas a pie, en bici y coche", "OSRM, servidor de FOSSGIS", "https://routing.openstreetmap.de"], ["Tiempo y clima", "Open-Meteo y ERA5 de Copernicus", "https://open-meteo.com"], ["Cambio de moneda", "Bancos centrales, mediante Frankfurter", "https://frankfurter.dev"],
  ["Satélite", "EOxCloudless 2016, EOX, CC BY 4.0", "https://cloudless.eox.at"], ["Festivos", "OpenHolidays (ODbL) y Nager.Date", "https://www.openholidaysapi.org"],
];
const V = ({ children }: { children?: React.ReactNode }) => <span className="v">{children}<ChevronRight size={17} /></span>;

export default function Profile() {
  const { prefs, trips, saved } = useStore(), [open, setOpen] = useState<"intereses" | "privacidad" | "fuentes" | "borrar" | "origen">();
  const alerts = async () => {
    if (prefs.alerts) return setPrefs({ alerts: false });
    if (!("Notification" in window)) return toast("Este navegador no admite avisos");
    if ((await Notification.requestPermission()) === "granted") setPrefs({ alerts: true }); else toast("Los avisos están bloqueados en el navegador");
  };
  const close = () => setOpen(undefined);
  return (
    <div className="wrap page" style={{ maxWidth: 680 }}><h1 className="sr">Perfil</h1>
      <input className="trip-title" style={{ fontSize: "clamp(2rem,4.2vw,3.1rem)" }} aria-label="Tu nombre" placeholder="Tu nombre" maxLength={40} value={prefs.name ?? ""} onChange={(e) => setPrefs({ name: e.target.value })} />
      <div className="stack" style={{ gap: 30, marginTop: 26 }}>
        <div className="group"><Link href="/viajes"><span>Viajes</span><V>{trips.length}</V></Link><Link href="/guardados"><span>Guardados</span><V>{saved.length}</V></Link></div>
        <section><h2 className="label" style={{ margin: "0 0 8px 18px" }}>Cómo viajas</h2><div className="group">
          <button onClick={() => setOpen("intereses")}><span>Intereses</span><V>{prefs.interests.length || "Ninguno"}</V></button>
          <label><span>Ritmo</span><select value={prefs.pace} onChange={(e) => setPrefs({ pace: e.target.value as Pace })}><option value="relajado">Relajado</option><option value="equilibrado">Equilibrado</option><option value="completo">Completo</option></select></label>
          <div><span>Kilómetros a pie al día</span><Stepper label="kilómetros a pie" value={prefs.maxWalkKm} min={2} max={16} onChange={(n) => setPrefs({ maxWalkKm: n })} /></div>
          <button onClick={() => setOpen("origen")}><span>Salgo desde</span><V>{prefs.origin?.name ?? "Sin indicar"}</V></button></div></section>
        <section><h2 className="label" style={{ margin: "0 0 8px 18px" }}>Aplicación</h2><div className="group">
          <InstallRow />
          <label><span>Moneda principal</span><select value={prefs.currency} onChange={(e) => setPrefs({ currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c} value={c} suppressHydrationWarning>{c} · {currencyName(c)}</option>)}</select></label>
          <button onClick={() => openConverter(10, prefs.currency === "USD" ? "EUR" : "USD", prefs.currency)}><span>Conversor</span><ArrowLeftRight size={18} color="var(--ink-2)" /></button>
          <label><span>Apariencia</span><select value={prefs.theme} onChange={(e) => setPrefs({ theme: e.target.value as Prefs["theme"] })}><option value="auto">Automática</option><option value="claro">Clara</option><option value="oscuro">Oscura</option></select></label>
          <div><span>Idioma</span><span className="v">Español</span></div>
          <div><span>Avisar de la próxima parada<br /><span className="tiny muted">Con la aplicación abierta</span></span><button role="switch" className="switch" aria-label="Avisar de la próxima parada" aria-checked={!!prefs.alerts} onClick={alerts} /></div></div></section>
        <section><h2 className="label" style={{ margin: "0 0 8px 18px" }}>Tus datos</h2><div className="group">
          <button onClick={() => setOpen("privacidad")}><span>Privacidad</span><V /></button>
          <button onClick={() => { download("loxo-copia.json", "application/json", exportAll()); toast("Copia descargada, sin las fotos del diario"); }}><span>Descargar copia</span></button>
          <button onClick={() => setOpen("fuentes")}><span>Fuentes</span><V /></button>
          <button style={{ color: "var(--bad)" }} onClick={() => setOpen("borrar")}>Borrar todo</button></div></section>
      </div>

      {open === "intereses" && <Modal title="Intereses" onClose={close}><div className="chips">{INTERESTS.map(([k, t]) => <button key={k} className="chip" aria-pressed={prefs.interests.includes(k)} onClick={() => setPrefs({ interests: prefs.interests.includes(k) ? prefs.interests.filter((x) => x !== k) : [...prefs.interests, k] })}>{t}</button>)}</div></Modal>}
      {open === "origen" && <Modal title="Salgo desde" onClose={close}><div className="stack" style={{ minHeight: 260, alignContent: "start" }}><Finder kind="city" autoFocus label="Ciudad de salida" placeholder="Tu ciudad" onPick={({ city }) => { if (city) { setPrefs({ origin: { name: city.name, lat: city.lat, lon: city.lon } }); close(); } }} />{prefs.origin && <button className="btn plain" onClick={() => { setPrefs({ origin: undefined }); close(); }}>Quitar {prefs.origin.name}</button>}</div></Modal>}
      {open === "privacidad" && <Modal title="Privacidad" onClose={close}><div className="stack"><p>Tus viajes viven solo en este navegador. No hay cuenta ni copia en la nube: descarga una de vez en cuando.</p><p>El copiloto envía a Anthropic tus mensajes y el itinerario abierto. Nunca reservas, gastos ni diario.</p></div></Modal>}
      {open === "fuentes" && <Modal title="Fuentes" onClose={close}><div>{SOURCES.map(([a, b, u]) => <p key={a} style={{ padding: "9px 0" }}><span className="small muted">{a}</span><br /><a className="link" href={u} target="_blank" rel="noreferrer">{b}</a></p>)}</div></Modal>}
      {open === "borrar" && <Modal title="¿Borrar todos tus datos?" onClose={close}><p>Viajes, guardados, preferencias y fotos de este dispositivo. No se puede deshacer.</p><div className="row" style={{ justifyContent: "end", marginTop: 20 }}><button className="btn" onClick={close}>Conservar</button><button className="btn danger" onClick={async () => { await wipe(); close(); toast("Datos borrados"); }}>Borrar todo</button></div></Modal>}
    </div>
  );
}
