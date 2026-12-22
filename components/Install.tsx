"use client";
import { ChevronRight, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Mark, Modal } from "./ui";

type Prompt = Event & { prompt: () => Promise<unknown> };
type Kind = "ios" | "android" | "otro";
const HIDE = "loxo-instalar-oculto";
let saved: Prompt | undefined;

/** Undefined mientras no se sabe o si Loxo ya está abierta como aplicación. */
function useInstall() {
  const [kind, setKind] = useState<Kind>(), [prompt, setPrompt] = useState(saved);
  useEffect(() => {
    if (matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone) return;
    const ua = navigator.userAgent;
    // El iPad se presenta como un Mac, pero con pantalla táctil.
    setKind(/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "ios" : /Android/.test(ua) ? "android" : "otro");
    const ready = (e: Event) => { e.preventDefault(); saved = e as Prompt; setPrompt(saved); }, done = () => { saved = undefined; setKind(undefined); };
    addEventListener("beforeinstallprompt", ready); addEventListener("appinstalled", done);
    return () => { removeEventListener("beforeinstallprompt", ready); removeEventListener("appinstalled", done); };
  }, []);
  return { kind, prompt, used: () => { saved = undefined; setPrompt(undefined); } };
}

function Steps({ kind, onClose }: { kind: Kind; onClose: () => void }) {
  return (
    <Modal title="Instalar Loxo" onClose={onClose}>
      {kind === "ios" ? <ol className="steps">
        <li>Abre esta página en <b>Safari</b>.</li>
        <li>Toca <b>Compartir</b>. Si no lo ves, está dentro del botón de los tres puntos.</li>
        <li>Elige <b>Añadir a pantalla de inicio</b>.</li>
        <li>Deja activado <b>Abrir como app web</b> y toca <b>Añadir</b>.</li>
      </ol> : <ol className="steps">
        <li>Abre el menú del navegador.</li>
        <li>Elige <b>Instalar</b> o <b>Añadir a pantalla de inicio</b>.</li>
      </ol>}
      {kind === "ios" && <p className="small muted" style={{ marginTop: 18 }}>Instálala antes de crear viajes: la app guarda los suyos aparte de Safari.</p>}
    </Modal>
  );
}

export function InstallRow() {
  const { kind, prompt, used } = useInstall(), [open, setOpen] = useState(false);
  if (!kind) return null;
  return <><button onClick={() => { if (prompt) { void prompt.prompt(); used(); } else setOpen(true); }}><span>Instalar Loxo</span><span className="v"><ChevronRight size={17} /></span></button>{open && <Steps kind={kind} onClose={() => setOpen(false)} />}</>;
}

/** Aviso en Inicio, solo en móviles y hasta que se cierra. */
export function InstallHint() {
  const { kind, prompt, used } = useInstall(), [open, setOpen] = useState(false), [hidden, setHidden] = useState(true);
  useEffect(() => { try { setHidden(!!localStorage.getItem(HIDE)); } catch { setHidden(false); } }, []);
  if (hidden || !kind || kind === "otro") return null;
  const hide = () => { setHidden(true); try { localStorage.setItem(HIDE, "1"); } catch { /* sin almacenamiento, reaparece */ } };
  return (
    <aside className="install" aria-label="Instalar Loxo"><Mark size={30} /><span>Úsala como una app</span>
      <button className="btn primary sm" onClick={() => { if (prompt) { void prompt.prompt(); used(); } else setOpen(true); }}>Instalar</button>
      <button className="icon-btn" aria-label="Cerrar aviso" onClick={hide}><X size={18} /></button>
      {open && <Steps kind={kind} onClose={() => setOpen(false)} />}</aside>
  );
}
