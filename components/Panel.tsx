"use client";
import { X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

const SNAPS = [22, 48, 90];
/** Panel del mapa: columna flotante en escritorio; en móvil, hoja que se arrastra entre tres alturas. */
export function Panel({ title, onClose, children, auto, open }: { title: string; onClose: () => void; children: ReactNode; auto?: boolean; /** Altura inicial en móvil, en %. */ open?: number }) {
  const el = useRef<HTMLElement>(null), [h, setH] = useState(open ?? SNAPS[1]), [drag, setDrag] = useState(false), from = useRef({ y: 0, h: 0, t: 0, moved: false });
  const down = (e: React.PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = { y: e.clientY, h, t: e.timeStamp, moved: false }; setDrag(true); };
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const d = ((from.current.y - e.clientY) / el.current!.parentElement!.clientHeight) * 100;
    if (Math.abs(d) > 1) from.current.moved = true;
    setH(Math.max(12, Math.min(94, from.current.h + d)));
  };
  const up = (e: React.PointerEvent) => {
    if (!drag) return;
    setDrag(false);
    // Un gesto rápido hacia abajo cierra o baja un nivel aunque el recorrido sea corto.
    const speed = (e.clientY - from.current.y) / Math.max(1, e.timeStamp - from.current.t), aim = h - speed * 26;
    if (aim < 13) return onClose();
    setH(SNAPS.reduce((a, b) => (Math.abs(b - aim) < Math.abs(a - aim) ? b : a)));
  };
  return (
    <section ref={el} className={`panel ${auto ? "auto" : ""} ${drag ? "dragging" : ""}`} style={{ "--h": `${h}%` } as React.CSSProperties} aria-label={title} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <button type="button" className="grab" aria-label={h > 60 ? "Reducir panel" : "Ampliar panel"} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(false)} onClick={() => { if (!from.current.moved) setH(h > 60 ? SNAPS[1] : SNAPS[2]); }} />
      <div className="panel-head"><h2 style={{ fontSize: "1.22rem" }} className="clamp2">{title}</h2><button className="icon-btn" aria-label="Cerrar" onClick={onClose}><X size={20} /></button></div>
      <div className="scroll">{children}</div>
    </section>
  );
}
