"use client";
import { Compass, House, Luggage, Map as MapIcon, Plus, Search as SearchIcon, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { fmtTime, nowIn } from "@/lib/geo";
import { useStore } from "@/lib/store";
import { Converter } from "./Price";
import { PlaceSheet } from "./PlaceCard";
import { openSearch, Search } from "./Search";
import { Mark, Toaster } from "./ui";

const NAV = [["/", "Inicio", House, /^\/$/], ["/explorar", "Explorar", Compass, /^\/(explorar|destino)/], ["/mapa", "Mapa", MapIcon, /^\/mapa/], ["/viajes", "Viajes", Luggage, /^\/(viaje|nuevo)/], ["/perfil", "Perfil", UserRound, /^\/(perfil|guardados)/]] as const;

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname(), { prefs, trips } = useStore(), [online, setOnline] = useState(true), [solid, setSolid] = useState(false);
  useEffect(() => {
    const f = () => setOnline(navigator.onLine), s = () => setSolid(scrollY > 12);
    f(); s(); addEventListener("online", f); addEventListener("offline", f); addEventListener("scroll", s, { passive: true });
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => { removeEventListener("online", f); removeEventListener("offline", f); removeEventListener("scroll", s); };
  }, []);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const f = () => { document.documentElement.dataset.theme = prefs.theme === "auto" ? (mq.matches ? "oscuro" : "claro") : prefs.theme; };
    f(); mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [prefs.theme]);
  // Aviso local de la siguiente parada. Solo funciona con la app abierta, y así se explica en Perfil.
  useEffect(() => {
    if (!prefs.alerts || !("Notification" in window) || Notification.permission !== "granted") return;
    const told = new Set<string>();
    const check = () => {
      for (const t of trips) for (const d of t.days) {
        const now = nowIn(t.brief.stops[d.stop].city.tz);
        if (d.date !== now.date) continue;
        const n = d.items.find((i) => !i.done && i.place && i.start - (i.leg?.minutes ?? 0) - now.minutes >= 0 && i.start - (i.leg?.minutes ?? 0) - now.minutes <= 10);
        if (n && !told.has(n.id)) { told.add(n.id); new Notification(n.title, { body: `Empieza a las ${fmtTime(n.start)}${n.leg ? `. ${n.leg.minutes} min de trayecto` : ""}`, icon: "/icon-192.png" }); }
      }
    };
    check();
    const i = setInterval(check, 60_000);
    return () => clearInterval(i);
  }, [prefs.alerts, trips]);

  const on = (re: RegExp) => (re.test(path) ? { "aria-current": "page" as const } : {});
  const onMap = path.startsWith("/mapa");
  return (
    <>
      <a href="#contenido" className="sr">Saltar al contenido</a>
      <header className={`bar ${solid && !onMap ? "solid" : ""}`}>
        <Link href="/" className="brand" aria-label="Loxo, inicio"><Mark /> Loxo</Link>
        <nav className="glass" aria-label="Principal">{NAV.map(([h, t, , re]) => <Link key={h} href={h} {...on(re)}>{t}</Link>)}</nav>
        <div className="end">
          {!onMap && <button className="round glass" aria-label="Buscar" title="Buscar (Ctrl K)" onClick={openSearch}><SearchIcon size={19} strokeWidth={1.8} /></button>}
          {!onMap && <Link href="/nuevo" className="round glass" aria-label="Crear viaje" title="Crear viaje"><Plus size={20} strokeWidth={1.8} /></Link>}
        </div>
      </header>
      {!online && <div className="offline" role="status">Sin conexión. Tus viajes siguen aquí.</div>}
      <main id="contenido">{children}</main>
      <nav className="tabbar" aria-label="Secciones">{NAV.map(([h, t, I, re]) => <Link key={h} href={h} {...on(re)}><I size={23} strokeWidth={1.7} />{t}</Link>)}</nav>
      <Search /><PlaceSheet /><Converter /><Toaster />
    </>
  );
}
