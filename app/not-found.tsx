import Link from "next/link";

export default function NotFound() {
  return (
    <div className="wrap page"><div className="empty"><h1 style={{ fontSize: "clamp(1.8rem,4vw,2.8rem)" }}>Fuera del mapa</h1>
      <p className="muted">Esta página no existe.</p>
      <div className="row wrap-x"><Link className="btn primary" href="/">Ir al inicio</Link><Link className="btn" href="/explorar">Explorar</Link></div></div></div>
  );
}
